#!/usr/bin/env node
const readline = require('readline');
const path = require('path');
const os = require('os');
const fs = require('fs');

const SIDECAR_VERSION = 'v4-vortex-ingame-menu';

const config = require('./configManager');
const auth = require('./authManager');
const mods = require('./modManager');
const launcher = require('./launcher');
const discord = require('./discordRPC');
const system = require('./systemIntegration');
const versions = require('./versionManager');

const ROOT = path.join(os.homedir(), '.vortex-client');
const MC_DIR = () => path.join(ROOT, 'profiles', config.getActiveProfile() ? config.listProfiles().activeId : 'default');
const LOG_DIR = path.join(ROOT, 'logs');
function safeLogValue(value) {
  let text;
  try { text = typeof value === 'string' ? value : JSON.stringify(value); } catch { text = String(value); }
  return text
    .replace(/(access[_-]?token|refresh[_-]?token|client[_-]?token|authorization|XBL3\.0)(\s*[:=]\s*|\s+)([^\s,;]+)/gi, '$1$2<redacted>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<IP address>')
    .replace(/\b(?:[a-f0-9]{1,4}:){2,7}[a-f0-9]{0,4}\b/gi, '<IP address>');
}
const emit = (event, data) => {
  if (['launch:status', 'launch:log', 'launch:exit', 'mods:progress'].includes(event)) {
    try {
      fs.mkdirSync(LOG_DIR, { recursive: true });
      fs.appendFileSync(path.join(LOG_DIR, 'launcher.log'), JSON.stringify({ at: new Date().toISOString(), event, data: safeLogValue(data) }) + '\n');
    } catch {}
  }
  process.stdout.write(JSON.stringify({ event, data }) + '\n');
};

let authSession = null;

try {
  config.init(path.join(ROOT, 'config'));
  fs.mkdirSync(MC_DIR(), { recursive: true });
  const initialSettings = config.getSettings();
  if (initialSettings.discordRpc !== false) discord.connect(initialSettings.discordClientId || '1581379764135010508');
} catch (e) {
  console.error('[sidecar] Boot error:', e);
}

const handlers = {
  // ═══════════ DEBUG ═══════════
  'debug:version': () => ({ version: SIDECAR_VERSION, handlers: Object.keys(handlers) }),
  'debug:handlers': () => Object.keys(handlers),

  // ═══════════ AUTH — TWO-STAGE FLOW ═══════════
  'auth:start': async () => {
    console.log('[auth:start] called');
    if (authSession?.status === 'pending') throw new Error('A Microsoft sign-in is already in progress');
    const dc = await auth.requestDeviceCode();
    const session = authSession = {
      device_code: dc.device_code,
      status: 'pending',
      profile: null,
      error: null,
      expires: Date.now() + (dc.expires_in * 1000),
    };

    (async () => {
      let intervalMs = (dc.interval || 5) * 1000;
      while (Date.now() < session.expires && session.status === 'pending') {
        await new Promise((r) => setTimeout(r, intervalMs));
        if (session.status !== 'pending') return;
        try {
          const token = await auth.pollForToken(session.device_code);
          if (token.error === 'authorization_pending') continue;
          if (token.error === 'slow_down') { intervalMs += 2000; continue; }
          if (token.error) throw new Error(token.error_description || token.error);
          if (token.access_token) {
            const mcData = await auth.exchangeForMinecraft(token.access_token);
            if (token.refresh_token) config.saveRefreshToken(mcData.profile.uuid, token.refresh_token);
            config.addAccount({ name: mcData.profile.name, uuid: mcData.profile.uuid });
            config.setActiveAccount(mcData.profile.uuid);
            auth.setCached(mcData.mclc, mcData.profile);
            session.status = 'success';
            session.profile = mcData.profile;
            discord.setIdle(mcData.profile.name);
            console.log('[auth:start] success for', mcData.profile.name);
            return;
          }
        } catch (err) {
          session.status = 'error';
          session.error = err.message;
          console.error('[auth:start] error:', err.message);
          return;
        }
      }
      if (session.status === 'pending') {
        session.status = 'error';
        session.error = 'Device code timed out';
      }
    })();

    return { userCode: dc.user_code, verificationUri: dc.verification_uri };
  },

  'auth:poll': () => {
    if (!authSession) return { status: 'idle' };
    return { status: authSession.status, profile: authSession.profile, error: authSession.error };
  },
  'auth:cancel': () => {
    if (authSession?.status === 'pending') authSession.status = 'cancelled';
    return { success: true };
  },

  'auth:trySilent': async () => {
    const p = await auth.tryAnySilentLogin(config.getActiveAccountUuid());
    if (p) { config.setActiveAccount(p.uuid); discord.setIdle(p.name); }
    return p ? { success: true, profile: p, accounts: config.listAccounts() } : { success: false, accounts: config.listAccounts() };
  },

  'auth:state': () => {
    const prof = auth.getCachedProfile();
    return prof ? { success: true, profile: prof, accounts: config.listAccounts() } : { success: false, accounts: config.listAccounts() };
  },

  'auth:logout': (p) => { auth.logout(p.uuid); return { success: true }; },
  'auth:switchAccount': async (p) => {
    const pr = await auth.silentLogin(p.uuid);
    if (!pr) return { success: false };
    config.setActiveAccount(pr.uuid);
    discord.setIdle(pr.name);
    return { success: true, profile: pr };
  },

  'profiles:list': () => config.listProfiles(),
  'profiles:setActive': (p) => { config.setActiveProfile(p.id); return config.listProfiles(); },
  'profiles:active': () => config.getActiveProfile(),
  'profiles:create': (p) => config.createProfile(p),
  'profiles:import': (p) => config.importProfile(p),
  'profiles:update': (p) => config.updateProfile(p.id, p.updates),
  'profiles:delete': (p) => config.deleteProfile(p.id),
  'versions:recent': () => versions.listRecent(),

  'settings:get': () => config.getSettings(),
  'settings:set': (p) => {
    const updates = p.updates || {};
    const wasDiscordEnabled = config.getSettings().discordRpc !== false;
    const saved = config.updateSettings(updates);
    if (Object.prototype.hasOwnProperty.call(updates, 'discordRpc') && wasDiscordEnabled !== (saved.discordRpc !== false)) {
      if (saved.discordRpc !== false) discord.connect(saved.discordClientId);
      else discord.disconnect();
    }
    return saved;
  },

  'mods:list': () => mods.listMods(MC_DIR(), config.getActiveProfile().version),
  'mods:toggle': (p) => mods.toggleMod(MC_DIR(), p.slug, p.enabled, config.getActiveProfile().version),
  'mods:installAll': async () => {
    await mods.installAll(MC_DIR(), (pr) => emit('mods:progress', pr), config.getActiveProfile().version);
    return mods.listMods(MC_DIR());
  },

  'submods:list': () => { try { return require('./submods').list(config.getSubmodConfig ? config.getSubmodConfig() : { submods: {} }); } catch { return []; } },
  'submods:save': (p) => { if (config.setSubmodConfig) config.setSubmodConfig(p.config); return { success: true }; },
  'submods:reset': () => { if (config.setSubmodConfig) config.setSubmodConfig({ submods: {} }); return { success: true }; },

  'launch:game': async (params = {}) => {
    const a = auth.getCachedAuth();
    const p = config.getActiveProfile();
    if (!a) throw new Error('Not logged in');
    emit('launch:status', 'Preparing mods…');
    await mods.installAll(MC_DIR(), (progress) => emit('mods:progress', progress), p.version);
    if (String(p.version) === '1.20.4' && mods.listMods(MC_DIR()).some((mod) => mod.slug === 'customnames' && mod.enabled)) {
      const badge = system.installPlayerBadge(MC_DIR(), a.name, p.version);
      if (badge.success) emit('launch:status', 'Vortex name badge ready');
      else emit('launch:log', `Name badge skipped: ${badge.reason}`);
    }
    emit('launch:status', 'Preparing the game…');
    const submodConfig = config.getSubmodConfig ? config.getSubmodConfig() : { submods: {} };
    const profileState = config.listProfiles();
    const profileId = profileState.activeId;
    const startedAt = Date.now();
    const child = await launcher.launch(MC_DIR(), a, p, submodConfig, emit, config.getSettings(), params.server || null);
    if (child && typeof child.once === 'function') {
      child.once('close', () => config.addProfilePlaytime(profileId, Date.now() - startedAt));
    }
    return { success: true };
  },

  'system:openUrl': (p) => system.openUrl(p.url),
  'system:openFolder': (p) => system.openFolder(p.path),
  'system:openScreenshots': () => system.openFolder(path.join(MC_DIR(), 'screenshots')),
  'system:openScreenshot': (p) => {
    const name = path.basename(String(p.name || ''));
    const file = path.join(MC_DIR(), 'screenshots', name);
    if (!/\.(png|jpe?g)$/i.test(name) || !fs.existsSync(file)) throw new Error('Screenshot no longer exists');
    return system.openFolder(file);
  },
  'system:openDataFolder': () => system.openFolder(ROOT),
  'system:listScreenshots': () => { try { return system.listScreenshots ? system.listScreenshots(MC_DIR()) : []; } catch { return []; } },
  'system:listDiagnosticFiles': () => system.listDiagnosticFiles(MC_DIR(), LOG_DIR),
  'system:readDiagnosticFile': (p) => system.readDiagnosticFile(MC_DIR(), LOG_DIR, p.path),
};

// ── Startup diagnostic ──
console.log('[Sidecar] ════════════════════════════════════════');
console.log('[Sidecar] Version: ' + SIDECAR_VERSION);
console.log('[Sidecar] Handlers (' + Object.keys(handlers).length + '):');
Object.keys(handlers).sort().forEach((k) => console.log('[Sidecar]   • ' + k));
console.log('[Sidecar] ════════════════════════════════════════');
console.log('[Sidecar] Ready');

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }
  const h = handlers[req.method];
  if (!h) {
    console.error('[Sidecar] Unknown method requested: ' + req.method);
    return process.stdout.write(JSON.stringify({ id: req.id, error: 'Unknown method: ' + req.method }) + '\n');
  }
  try {
    const res = await h(req.params || {});
    process.stdout.write(JSON.stringify({ id: req.id, result: res }) + '\n');
  } catch (err) {
    console.error(`[sidecar] ${req.method} error:`, err.message);
    process.stdout.write(JSON.stringify({ id: req.id, error: err.message }) + '\n');
  }
});

// ── CRITICAL: exit cleanly when stdin closes (fixes build hang) ──
rl.on('close', () => process.exit(0));

// ── Clean exit on SIGTERM / SIGINT ──
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));

// ── Prevent crashes from taking down the sidecar ──
process.on('uncaughtException', (err) => {
  console.error('[Sidecar] uncaughtException:', err.message);
  process.stdout.write(JSON.stringify({ id: null, error: 'uncaught: ' + err.message }) + '\n');
});
process.on('unhandledRejection', (err) => {
  console.error('[Sidecar] unhandledRejection:', err && err.message ? err.message : err);
});
