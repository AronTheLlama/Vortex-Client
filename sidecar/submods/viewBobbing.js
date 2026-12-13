'use strict';

/** View Bobbing: stops the camera shaking while you move, which helps aim in PvP. */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'viewBobbing',
  name: 'No View Bobbing',
  category: 'pvp',
  description: 'Controls the camera shake while walking. Off by default for steadier aim.',
  settings: {
    bobView: { type: 'boolean', label: 'View bobbing', default: false },
  },

  apply(settings) {
    return { options: { bobView: settings.bobView } };
  },
});
