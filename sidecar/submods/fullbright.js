'use strict';

/**
 * Fullbright: sets the brightness (gamma) far above what the in-game slider allows.
 * options.txt accepts values over 1.0 and the game honours them, so caves and nights are fully lit.
 */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'fullbright',
  name: 'Fullbright',
  category: 'utility',
  description: 'Fully lights caves and nights by raising brightness past the in-game maximum.',
  settings: {
    gamma: {
      type: 'number',
      label: 'Brightness',
      description: 'The in-game slider stops at 1. Higher values light everything up.',
      min: 1,
      max: 1000,
      default: 100,
    },
  },

  apply(settings) {
    return { options: { gamma: settings.gamma } };
  },
});
