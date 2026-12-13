const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const vortexClientJar = require('./vortexClientMod');

const UA = 'VortexClient/1.0.0';
// This list acts as our "Mixins" and performance patches
const MODS = [
  { slug: 'fabric-api', cat: 'Core', name: 'Fabric API', desc: 'Base library required by all mods.', required: true, on: true },
  { slug: 'sodium', cat: 'Performance', name: 'Sodium', desc: 'Modern rendering engine — huge FPS boost.', on: true },
  { slug: 'lithium', cat: 'Performance', name: 'Lithium', desc: 'Tick physics & AI optimizations.', on: true },
  { slug: 'ferrite-core', cat: 'Performance', name: 'FerriteCore', desc: 'Reduces memory usage by 20-40%.', on: true },
  { slug: 'krypton', cat: 'Performance', name: 'Krypton', desc: 'Optimized networking stack.', on: true },
  { slug: 'entityculling', cat: 'Performance', name: 'Entity Culling', desc: 'Skips rendering hidden entities.', on: true },
  { slug: 'immediatelyfast', cat: 'Performance', name: 'ImmediatelyFast', desc: 'Faster HUD and sign rendering.', on: true },
  { slug: 'evergreenhud', cat: 'Combat', name: 'EvergreenHUD', desc: 'FPS, Ping, Keystrokes, CPS, Armor, Combo.', on: true },
  { slug: 'toggle-toggle-sprint', cat: 'Combat', name: 'Toggle Sprint', desc: 'Toggle sprint/sneak without holding keys.', on: true },
  { slug: 'appleskin', cat: 'Utility', name: 'AppleSkin', desc: 'Shows hidden saturation in tooltips.', on: true },
  { slug: 'mod-menu', cat: 'Core', name: 'Mod Menu', desc: 'In-game mod list and config screen.', required: true, on: true },
  { slug: 'zoomify', cat: 'Utility', name: 'Zoomify', desc: 'OptiFine-style zoom (hold C to zoom).', on: true },
  { slug: 'gamma-utils', cat: 'Visuals', name: 'Gamma Utils (Fullbright)', desc: 'In-game gamma and night-vision controls for Fabric; enable here, then configure its keybind in Minecraft.', on: false },
  { slug: 'customnames', cat: 'Visuals', name: 'Vortex Name Badge', desc: 'Adds your Vortex logo beside your own in-game name using your local logo image.', on: true },
  { slug: 'iris', cat: 'Visuals', name: 'Iris Shaders', desc: 'Shader pack support, works with Sodium.', on: false },
  { slug: 'xaeros-minimap', cat: 'Utility', name: "Xaero's Minimap", desc: 'Popular minimap overlay.', on: false },
  { slug: 'e4mc', cat: 'Utility', name: 'e4mc World Hosting', desc: 'Enable this mod, open a singleplayer world to LAN, and share the temporary e4mc address with friends.', on: false },
];

// Zoomify's 1.20.4 Fabric build declares these as required libraries. Keep the
// minimums aligned with its metadata so an old or incompatible jar is not used.
const REQUIRED_LIBRARIES = [
  { slug: 'fabric-language-kotlin', name: 'Fabric Language Kotlin', minimum: '1.13.8+kotlin.2.3.0' },
  // Modrinth's project slug is "yacl"; the Fabric mod ID is yet_another_config_lib_v3.
  { slug: 'yacl', name: 'YetAnotherConfigLib v3', minimum: '3.6.6' },
  { slug: 'cloth-config', name: 'Cloth Config API', minimum: '0' },
];

function getDirs(mcDir) { const md = path.join(mcDir, 'mods'), dd = path.join(mcDir, 'mods-disabled'); fs.mkdirSync(md, { recursive: true }); fs.mkdirSync(dd, { recursive: true }); return { md, dd }; }
function getReg(mcDir) { try { return JSON.parse(fs.readFileSync(path.join(mcDir, 'mods-registry.json'))); } catch { return {}; } }
function saveReg(mcDir, r) { fs.writeFileSync(path.join(mcDir, 'mods-registry.json'), JSON.stringify(r)); }

function installVortexClient(mcDir, mcVersion, reg, dirs, onProgress) {
  if (String(mcVersion) !== '1.20.4') return;
  const entry = reg['vortex-client'];
  if (entry?.filename && fs.existsSync(path.join(dirs.md, entry.filename))) return;
  const filename = 'vortex-client-1.0.0+mc1.20.4.jar';
  const target = path.join(dirs.md, filename);
  fs.writeFileSync(target, Buffer.from(vortexClientJar, 'base64'));
  reg['vortex-client'] = { filename, enabled: true, version: '1.0.0' };
  saveReg(mcDir, reg);
  onProgress({ slug: 'vortex-client', status: 'installed', message: 'Vortex in-game menu' });
}

function applyInGameModToggles(mcDir, reg, dirs) {
  let options;
  try { options = JSON.parse(fs.readFileSync(path.join(mcDir, 'config', 'vortex-client.json'), 'utf8')); } catch { return; }
  if (!options.mods || typeof options.mods !== 'object') return;
  for (const [slug, enabled] of Object.entries(options.mods)) {
    if (typeof enabled !== 'boolean') continue;
    const entry = reg[slug];
    if (!entry?.filename || MODS.find((m) => m.slug === slug)?.required) continue;
    const active = path.join(dirs.md, entry.filename);
    const disabled = path.join(dirs.dd, entry.filename);
    if (enabled && fs.existsSync(disabled)) fs.renameSync(disabled, active);
    else if (!enabled && fs.existsSync(active)) fs.renameSync(active, disabled);
    if (fs.existsSync(active) || fs.existsSync(disabled)) entry.enabled = enabled;
  }
  saveReg(mcDir, reg);
}

function compareDottedVersions(a, b) {
  const numbers = (v) => (String(v).match(/\d+/g) || []).map(Number);
  const left = numbers(a), right = numbers(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const delta = (left[i] || 0) - (right[i] || 0);
    if (delta) return delta;
  }
  return 0;
}

async function installRequiredLibrary(mcDir, library, mcVersion, onProgress, reg, dirs) {
  const entry = reg[library.slug];
  if (entry?.filename) {
    const active = path.join(dirs.md, entry.filename);
    const disabled = path.join(dirs.dd, entry.filename);
    if (entry.version && compareDottedVersions(entry.version, library.minimum) >= 0 && fs.existsSync(active)) return;
    if (entry.version && compareDottedVersions(entry.version, library.minimum) >= 0 && fs.existsSync(disabled)) {
      fs.renameSync(disabled, active);
      entry.enabled = true;
      saveReg(mcDir, reg);
      return;
    }
  }

  onProgress({ slug: library.slug, status: 'downloading', message: `Required by Zoomify (${library.name})` });
  const query = new URLSearchParams({
    loaders: JSON.stringify(['fabric']),
    game_versions: JSON.stringify([String(mcVersion)]),
  });
  const response = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(library.slug)}/version?${query}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`${library.name} lookup failed (HTTP ${response.status})`);
  const versions = await response.json();
  const compatible = (Array.isArray(versions) ? versions : []).filter((version) =>
    Array.isArray(version.game_versions) && version.game_versions.includes(String(mcVersion)) &&
    Array.isArray(version.loaders) && version.loaders.includes('fabric') &&
    compareDottedVersions(version.version_number, library.minimum) >= 0
  );
  const selected = compatible.find((version) => version.version_type === 'release') || compatible[0];
  if (!selected) {
    throw new Error(`${library.name} ${library.minimum}+ has no Fabric build for Minecraft ${mcVersion}; update or disable Zoomify`);
  }
  const file = selected.files?.find((candidate) => candidate.primary) || selected.files?.[0];
  if (!file?.url || !file?.filename || path.basename(file.filename) !== file.filename) {
    throw new Error(`${library.name} returned an invalid download file`);
  }

  const finalPath = path.join(dirs.md, file.filename);
  const tempPath = `${finalPath}.part`;
  try {
    const download = await fetch(file.url, { headers: { 'User-Agent': UA } });
    if (!download.ok) throw new Error(`${library.name} download failed (HTTP ${download.status})`);
    const stream = fs.createWriteStream(tempPath);
    await new Promise((resolve, reject) => {
      stream.once('finish', resolve);
      stream.once('error', reject);
      download.body.once('error', reject);
      download.body.pipe(stream);
    });
    fs.renameSync(tempPath, finalPath);
  } catch (error) {
    try { fs.unlinkSync(tempPath); } catch {}
    throw error;
  }
  reg[library.slug] = { filename: file.filename, enabled: true, version: selected.version_number };
  if (entry?.filename && entry.filename !== file.filename) {
    for (const directory of [dirs.md, dirs.dd]) {
      try { fs.unlinkSync(path.join(directory, entry.filename)); } catch {}
    }
  }
  saveReg(mcDir, reg);
  onProgress({ slug: library.slug, status: 'installed', message: `Required by Zoomify (${selected.version_number})` });
}

module.exports = {
  listMods: (mcDir, mcVersion = '1.20.4') => {
    const reg = getReg(mcDir); const { md, dd } = getDirs(mcDir);
    const supported = String(mcVersion) === '1.20.4';
    const available = MODS.map(m => {
      const e = reg[m.slug] || {}; let installed = false, on = false;
      if (e.filename) { if (fs.existsSync(path.join(md, e.filename))) { installed = true; on = true; } else if (fs.existsSync(path.join(dd, e.filename))) { installed = true; on = false; } }
      return { slug: m.slug, name: m.name, desc: m.desc, category: m.cat, required: !!m.required, installed, enabled: on, supported };
    });
    const vortex = reg['vortex-client'];
    available.push({ slug: 'vortex-client', name: 'Vortex In-Game Menu', desc: 'Right Shift menu, performance HUD, mod controls, and cosmetics links.', category: 'Client', required: true, installed: !!vortex?.filename && fs.existsSync(path.join(md, vortex.filename)), enabled: supported, supported });
    return available;
  },
  toggleMod: (mcDir, slug, enabled, mcVersion = '1.20.4') => {
    if (String(mcVersion) !== '1.20.4') return { success: false, error: `Fabric mods are currently available only for Minecraft 1.20.4; this profile is ${mcVersion}` };
    const reg = getReg(mcDir); const e = reg[slug];
    if (!e || !e.filename) return { success: false, error: 'Not installed' };
    const m = MODS.find(x => x.slug === slug);
    if (m?.required && !enabled) return { success: false, error: 'Required' };
    const { md, dd } = getDirs(mcDir);
    const from = enabled ? path.join(dd, e.filename) : path.join(md, e.filename);
    const to = enabled ? path.join(md, e.filename) : path.join(dd, e.filename);
    if (fs.existsSync(from)) { fs.renameSync(from, to); reg[slug].enabled = enabled; saveReg(mcDir, reg); return { success: true }; }
    return { success: false, error: 'File missing' };
  },
  installAll: async (mcDir, onProgress = () => {}, mcVersion = '1.20.4') => {
    const reg = getReg(mcDir); const { md, dd } = getDirs(mcDir);
    if (String(mcVersion) !== '1.20.4') {
      onProgress({ slug: 'vortex-client', status: 'unavailable', message: `The bundled Fabric mod pack targets Minecraft 1.20.4; skipping mod changes for ${mcVersion}` });
      return;
    }
    applyInGameModToggles(mcDir, reg, { md, dd });
    installVortexClient(mcDir, mcVersion, reg, { md, dd }, onProgress);
    for (const m of MODS) {
      const e = reg[m.slug];
      if (e?.filename && (fs.existsSync(path.join(md, e.filename)) || fs.existsSync(path.join(dd, e.filename)))) continue;
      onProgress({ slug: m.slug, status: 'downloading' });
      try {
        const query = new URLSearchParams({ loaders: JSON.stringify(['fabric']), game_versions: JSON.stringify([String(mcVersion)]) });
        const vRes = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(m.slug)}/version?${query}`, { headers: { 'User-Agent': UA } });
        if (!vRes.ok) throw new Error(`Modrinth returned HTTP ${vRes.status}`);
        const versions = await vRes.json();
        if (!Array.isArray(versions) || !versions.length) {
          onProgress({ slug: m.slug, status: 'unavailable', message: `No Fabric build for Minecraft ${mcVersion}` });
          continue;
        }
        const file = versions[0].files[0]; const dir = m.on ? md : dd;
        const dl = await fetch(file.url, { headers: { 'User-Agent': UA } });
        if (!dl.ok) throw new Error(`Mod download returned HTTP ${dl.status}`);
        const ws = fs.createWriteStream(path.join(dir, file.filename));
        await new Promise((resolve, reject) => {
          ws.once('finish', resolve);
          ws.once('error', reject);
          dl.body.once('error', reject);
          dl.body.pipe(ws);
        });
        reg[m.slug] = { filename: file.filename, enabled: m.on }; saveReg(mcDir, reg); onProgress({ slug: m.slug, status: 'installed' });
      } catch (err) { onProgress({ slug: m.slug, status: 'error', message: err.message }); }
    }

    // Existing installations need this check too: previously installed
    // Zoomify was skipped, leaving its undeclared-in-launcher dependencies out.
    const zoomify = reg.zoomify;
    if (String(mcVersion) === '1.20.4' && zoomify?.filename && fs.existsSync(path.join(md, zoomify.filename))) {
      for (const library of REQUIRED_LIBRARIES.slice(0, 2)) {
        await installRequiredLibrary(mcDir, library, mcVersion, onProgress, reg, { md, dd });
      }
    }
    const customNames = reg.customnames;
    if (String(mcVersion) === '1.20.4' && customNames?.filename && fs.existsSync(path.join(md, customNames.filename))) {
      await installRequiredLibrary(mcDir, REQUIRED_LIBRARIES[2], mcVersion, onProgress, reg, { md, dd });
    }
  }
};
