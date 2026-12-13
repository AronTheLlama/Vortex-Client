const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const optionsFile = require('./submods/_optionsFile');

function redactDiagnosticText(text) {
  return String(text)
    .replace(/\(Session ID is token:[^\r\n)]*\)?/gi, '(Session ID is token:<redacted>)')
    .replace(/((?:access[_-]?token|refresh[_-]?token|client[_-]?token|authorization|XBL3\.0|session)\s*[:= ]\s*)[^\s,;]+/gi, '$1<redacted>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<IP address>')
    .replace(/\b(?:[a-f0-9]{1,4}:){2,7}[a-f0-9]{0,4}\b/gi, '<IP address>');
}

function open(target) {
  const child = spawn('xdg-open', [String(target)], { detached: true, stdio: 'ignore' });
  child.once('error', (error) => console.error('[system] Could not open target:', error.message));
  child.unref();
  return { success: true };
}

module.exports = {
  openFolder: (p) => open(p),
  openUrl: (url) => open(url),
  listScreenshots: (gameDir) => {
    const dir = path.join(gameDir, 'screenshots');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((name) => /\.(png|jpe?g)$/i.test(name))
      .map((name) => {
        const stat = fs.statSync(path.join(dir, name));
        return { name, modifiedAt: stat.mtimeMs };
      })
      .sort((a, b) => b.modifiedAt - a.modifiedAt);
  },
  listDiagnosticFiles: (gameDir, logDir) => {
    const files = [];
    const add = (base, folder, predicate) => {
      if (!fs.existsSync(folder)) return;
      for (const name of fs.readdirSync(folder)) {
        const full = path.join(folder, name);
        try {
          const stat = fs.statSync(full);
          if (stat.isFile() && predicate(name)) files.push({ path: path.relative(base, full), size: stat.size, modifiedAt: stat.mtimeMs });
        } catch {}
      }
    };
    const root = path.resolve(gameDir);
    add(root, path.join(root, 'config'), (name) => /\.(json|json5|toml|properties|cfg|txt)$/i.test(name));
    add(root, path.join(root, 'crash-reports'), (name) => /\.(txt|log)$/i.test(name));
    for (const name of ['options.txt']) {
      const full = path.join(root, name);
      try { const stat = fs.statSync(full); if (stat.isFile()) files.push({ path: name, size: stat.size, modifiedAt: stat.mtimeMs }); } catch {}
    }
    add(path.resolve(logDir), path.resolve(logDir), (name) => name.endsWith('.log'));
    return files.sort((a, b) => b.modifiedAt - a.modifiedAt);
  },
  readDiagnosticFile: (gameDir, logDir, relativePath) => {
    const rel = String(relativePath || '').replace(/\\/g, '/');
    if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) throw new Error('Invalid diagnostic file path');
    const gameRoot = path.resolve(gameDir);
    const logRoot = path.resolve(logDir);
    const inGame = path.resolve(gameRoot, rel);
    const inLogs = path.resolve(logRoot, rel);
    const allowed = inGame.startsWith(gameRoot + path.sep) &&
      (rel === 'options.txt' || rel.startsWith('config/') || rel.startsWith('crash-reports/'))
      ? inGame
      : (inLogs.startsWith(logRoot + path.sep) && rel.endsWith('.log') ? inLogs : null);
    if (!allowed || !fs.existsSync(allowed) || !fs.statSync(allowed).isFile()) throw new Error('File is not available to inspect');
    const size = fs.statSync(allowed).size;
    if (size > 1024 * 1024) throw new Error('File is too large to preview (limit 1 MB)');
    return redactDiagnosticText(fs.readFileSync(allowed, 'utf8'));
  },
  installPlayerBadge: (gameDir, playerName, mcVersion) => {
    if (String(mcVersion) !== '1.20.4') return { success: false, reason: 'The automatic badge currently supports Minecraft 1.20.4.' };
    const logo = path.join(require('os').homedir(), 'Pobrane', 'logo.png');
    if (!fs.existsSync(logo)) return { success: false, reason: `Logo file not found: ${logo}` };

    const packDir = path.join(gameDir, 'resourcepacks', 'Vortex Client Badge');
    const texture = path.join(packDir, 'assets', 'vortex', 'textures', 'font', 'badge.png');
    const font = path.join(packDir, 'assets', 'minecraft', 'font', 'default.json');
    const meta = path.join(packDir, 'pack.mcmeta');
    fs.mkdirSync(path.dirname(texture), { recursive: true });
    fs.mkdirSync(path.dirname(font), { recursive: true });
    fs.copyFileSync(logo, texture);
    fs.writeFileSync(meta, JSON.stringify({ pack: { pack_format: 22, description: 'Vortex Client player logo badge' } }, null, 2));
    fs.writeFileSync(font, JSON.stringify({ providers: [
      { type: 'bitmap', file: 'vortex:font/badge.png', height: 8, ascent: 7, chars: ['\uE000'] },
      { type: 'reference', id: 'minecraft:include/default' },
    ] }, null, 2));

    const optionsPath = path.join(gameDir, 'options.txt');
    const currentOptions = optionsFile.read(optionsPath);
    let resourcePacks = [];
    try { resourcePacks = JSON.parse(currentOptions.get('resourcePacks') || '["vanilla"]'); } catch {}
    if (!Array.isArray(resourcePacks)) resourcePacks = ['vanilla'];
    const packId = 'file/Vortex Client Badge';
    if (!resourcePacks.includes(packId)) resourcePacks.push(packId);
    optionsFile.patch(optionsPath, { resourcePacks: JSON.stringify(resourcePacks) });

    const configPath = path.join(gameDir, 'config', 'customnames.json5');
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    let config = { enabled: true, chatModification: true, globalConfig: {}, playerEntries: [] };
    try { config = { ...config, ...JSON.parse(fs.readFileSync(configPath, 'utf8')) }; }
    catch (error) {
      if (fs.existsSync(configPath)) {
        const backup = `${configPath}.vortex-backup`;
        if (!fs.existsSync(backup)) fs.copyFileSync(configPath, backup);
      }
    }
    if (!Array.isArray(config.playerEntries)) config.playerEntries = [];
    let entry = config.playerEntries.find((item) => String(item.playerName || '').toLowerCase() === String(playerName || '').toLowerCase());
    if (!entry) { entry = { enabled: true, playerName: String(playerName || '') }; config.playerEntries.push(entry); }
    entry.enabled = true;
    entry.suffixEnabled = true;
    entry.suffix = ' \uE000';
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    return { success: true, packDir, configPath };
  }
};
