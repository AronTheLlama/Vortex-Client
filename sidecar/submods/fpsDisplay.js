'use strict';

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'fpsDisplay',
  name: 'FPS Display',
  category: 'hud',
  description: 'Shows a live FPS counter on the Minecraft 1.8.9 HUD. Position it in Vortex HUD Layout.',
  apply() { return {}; },
});
