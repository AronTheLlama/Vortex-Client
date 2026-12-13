'use strict';

/**
 * Zoom: binds the OptiFine zoom key.
 *
 * Vanilla 1.8.9 has no zoom, so this only does something when OptiFine is in the mods folder.
 * The submod warns at launch if it cannot find it.
 */

const fs = require('fs');
const { defineSubmod } = require('./_base');
const { keyCode } = require('./_keys');

function hasOptiFine(modsDir) {
  try {
    return fs.readdirSync(modsDir).some((f) => /optifine/i.test(f) && /\.jar$/i.test(f));
  } catch {
    return false;
  }
}

module.exports = defineSubmod({
  id: 'zoom',
  name: 'Zoom',
  category: 'utility',
  description: 'Hold the selected key to zoom. Uses the Vortex client hook on Minecraft 1.8.9; other versions need OptiFine.',
  settings: {
    key: { type: 'key', label: 'Zoom key', default: 'C' },
  },

  apply(settings, ctx) {
    const warnings = [];
    if (String(ctx.mcVersion) !== '1.8.9' && !hasOptiFine(ctx.modsDir)) {
      warnings.push('OptiFine was not found in the mods folder, so the zoom key will not do anything.');
    }
    return { options: { 'key_of.key.zoom': keyCode(settings.key) }, warnings };
  },
});
