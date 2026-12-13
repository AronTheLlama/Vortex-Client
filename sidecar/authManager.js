const { spawn } = require('child_process');
const configManager = require('./configManager');
const fetch = require('node-fetch');

let cachedAuth = null, cachedProfile = null;
const CLIENT_ID = 'e16699bb-2aa8-46da-b5e3-45cbcce29091';
const MS_AUTH = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';

async function readJsonResponse(response, service) {
  const body = await response.text();
  let data;
  try { data = body ? JSON.parse(body) : {}; }
  catch { throw new Error(`${service} returned HTTP ${response.status} with an unreadable response`); }

  if (!response.ok) {
    const code = data.error || data.XErr;
    const description = data.error_description || data.errorMessage || data.Message || data.message;
    // Minecraft Services often returns useful diagnostics in errorMessage,
    // which was previously discarded and left users with only "HTTP 401".
    // Keep this to service-provided error fields; never include request bodies
    // or authorization headers, which contain credentials.
    const requestId = data.requestId || data.request_id || response.headers.get('x-request-id');
    const details = [description, data.path ? `endpoint: ${data.path}` : null, requestId ? `request id: ${requestId}` : null]
      .filter(Boolean).join('; ');
    throw new Error(`${service} error${code ? ` (${code})` : ''}: ${details || `HTTP ${response.status}`}`);
  }
  return data;
}

async function postJson(url, body, service, headers = {}) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    timeout: 15000,
  });
  return readJsonResponse(response, service);
}

async function postJsonWithRetry(url, body, service, headers = {}, maxRetries = 2) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
        body: JSON.stringify(body),
        timeout: 15000,
      });
    } catch (error) {
      if (attempt >= maxRetries) throw new Error(`${service} request failed after ${attempt + 1} attempts: ${error.message}`);
      const delay = Math.min(4000, 1000 * (2 ** attempt));
      console.warn(`[auth] ${service} network request failed; retry ${attempt + 1}/${maxRetries} in ${delay} ms`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      continue;
    }

    const retryable = response.status === 408 || response.status === 429 || response.status === 500 || response.status === 502 || response.status === 503 || response.status === 504;
    if (retryable && attempt < maxRetries) {
      const retryAfter = Number(response.headers.get('retry-after'));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(10000, retryAfter * 1000)
        : Math.min(4000, 1000 * (2 ** attempt));
      response.body?.resume();
      console.warn(`[auth] ${service} returned HTTP ${response.status}; retry ${attempt + 1}/${maxRetries} in ${delay} ms`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      continue;
    }
    return readJsonResponse(response, service);
  }
}

const openBrowser = (url) => {
  const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
  child.once('error', (error) => console.error('[auth] Could not open sign-in page:', error.message));
  child.unref();
};

async function requestDeviceCode() {
  const scopes = 'XboxLive.signin offline_access';
  const dcRes = await fetch(`${MS_AUTH}/devicecode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, scope: scopes }),
  });
  const dc = await readJsonResponse(dcRes, 'Microsoft sign-in');
  if (!dc.device_code || !dc.user_code || !dc.verification_uri) {
    throw new Error('Microsoft sign-in returned an incomplete device code response');
  }
  openBrowser(dc.verification_uri);
  return dc;
}

async function pollForToken(deviceCode) {
  const tr = await fetch(`${MS_AUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: CLIENT_ID,
      device_code: deviceCode,
    }),
  });
  // OAuth device-code polling reports authorization_pending and slow_down in
  // JSON bodies; these are expected protocol responses, even when non-2xx.
  const body = await tr.text();
  try { return body ? JSON.parse(body) : {}; }
  catch { throw new Error(`Microsoft token endpoint returned HTTP ${tr.status} with an unreadable response`); }
}

async function exchangeForMinecraft(msToken) {
  const xbl = await postJson('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msToken}` },
    RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT',
  }, 'Xbox Live', { 'x-xbl-contract-version': '1' });
  if (!xbl.Token) throw new Error('Xbox Live did not return an authentication token');

  const xsts = await postJsonWithRetry('https://xsts.auth.xboxlive.com/xsts/authorize', {
    Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
    RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT',
  }, 'Xbox security (XSTS)', { 'x-xbl-contract-version': '1' });
  if (!xsts.Token) throw new Error('Xbox security (XSTS) did not return an authentication token');

  const userHash = xsts.DisplayClaims?.xui?.[0]?.uhs;
  if (!userHash) throw new Error('Xbox security (XSTS) response did not include a user hash');
  const mc = await postJson('https://api.minecraftservices.com/authentication/login_with_xbox', {
    identityToken: `XBL3.0 x=${userHash};${xsts.Token}`,
    ensureLegacyEnabled: true,
  }, 'Minecraft Services sign-in');
  if (!mc.access_token) throw new Error('Minecraft Services did not return an access token');

  const profRes = await fetch('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: `Bearer ${mc.access_token}` } });
  const prof = await readJsonResponse(profRes, 'Minecraft profile');
  if (!prof.id || !prof.name) throw new Error('Minecraft profile response did not include a player name and UUID');

  return {
    mclc: {
      access_token: mc.access_token,
      client_token: 'vortex',
      uuid: prof.id,
      name: prof.name,
      user_properties: '{}',
      meta: { type: 'msa', clientId: CLIENT_ID, xuid: xsts.DisplayClaims?.xui?.[0]?.xid },
    },
    profile: { name: prof.name, uuid: prof.id, skins: prof.skins || [], capes: prof.capes || [] }
  };
}

async function silentLogin(uuid) {
  const rt = configManager.loadRefreshToken(uuid);
  if (!rt) return null;
  try {
    const tr = await fetch(`${MS_AUTH}/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: CLIENT_ID, refresh_token: rt, scope: 'XboxLive.signin offline_access' }),
    });
    const body = await tr.text();
    let ms;
    try { ms = body ? JSON.parse(body) : {}; }
    catch { throw new Error(`Microsoft refresh endpoint returned HTTP ${tr.status} with an unreadable response`); }
    if (!tr.ok || !ms.access_token) {
      if (ms.error === 'invalid_grant' || ms.error === 'invalid_client') configManager.clearRefreshToken(uuid);
      return null;
    }
    const data = await exchangeForMinecraft(ms.access_token);
    if (ms.refresh_token) configManager.saveRefreshToken(uuid, ms.refresh_token);
    cachedAuth = data.mclc; cachedProfile = data.profile;
    return data.profile;
  } catch { return null; }
}

async function tryAnySilentLogin(preferred) {
  if (preferred) { const r = await silentLogin(preferred); if (r) return r; }
  for (const u of configManager.listRefreshTokenUUIDs()) { if (u === preferred) continue; const r = await silentLogin(u); if (r) return r; }
  return null;
}

module.exports = {
  requestDeviceCode,
  pollForToken,
  exchangeForMinecraft,
  silentLogin,
  tryAnySilentLogin,
  getCachedAuth: () => cachedAuth,
  getCachedProfile: () => cachedProfile,
  setCached: (auth, profile) => {
    cachedAuth = auth;
    cachedProfile = auth ? (profile || { name: auth.name, uuid: auth.uuid }) : null;
  },
  logout: (uuid) => { configManager.clearRefreshToken(uuid); if (cachedProfile?.uuid === uuid) { cachedAuth = null; cachedProfile = null; } }
};
