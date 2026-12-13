'use strict';

/**
 * FOV Changer: sets your field of view in degrees at every launch.
 * options.txt stores FOV normalised as (degrees - 70) / 40, so 70 -> 0.0, 90 -> 0.5, 110 -> 1.0.
 */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'fovChanger',
  name: 'FOV Changer',
  category: 'utility',
  description: 'Locks your field of view to an exact value in degrees.',
  settings: {
    fov: { type: 'number', label: 'Field of view', min: 30, max: 110, integer: true, default: 90 },
  },

  apply(settings) {
    return { options: { fov: (settings.fov - 70) / 40 } };
  },
});
