'use strict';

const fetch = require('node-fetch');
const FALLBACK_RELEASES = ['26.4', '26.3', '26.2', '26.1.1'];
let cached = null;

async function listRecent() {
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.versions;
  try {
    const response = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', {
      timeout: 6000,
      headers: { 'User-Agent': 'VortexClient/1.0.0', Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Mojang returned HTTP ${response.status}`);
    const manifest = await response.json();
    const recent = Array.isArray(manifest.versions)
      ? manifest.versions.filter((version) => version.type === 'release').slice(0, 4).map((version) => ({
          id: String(version.id), releaseTime: String(version.releaseTime || ''),
        }))
      : [];
    if (!recent.length) throw new Error('Mojang manifest did not contain releases');
    cached = { at: Date.now(), versions: recent };
    return recent;
  } catch (_) {
    return cached?.versions?.length ? cached.versions : FALLBACK_RELEASES.map((id) => ({ id, releaseTime: '' }));
  }
}

module.exports = { listRecent };
