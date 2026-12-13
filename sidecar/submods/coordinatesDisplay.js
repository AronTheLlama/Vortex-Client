'use strict';

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'coordinatesDisplay',
  name: 'Coordinates Display',
  category: 'hud',
  description: 'Shows your XYZ coordinates on the Minecraft 1.8.9 HUD. Position it in Vortex HUD Layout.',
  apply() { return {}; },
});
