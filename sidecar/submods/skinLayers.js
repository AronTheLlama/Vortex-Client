'use strict';

/** Skin Layers: show or hide each outer skin layer (cape, jacket, sleeves, pants, hat) at every launch. */

const { defineSubmod } = require('./_base');

const PARTS = {
  cape: 'Cape',
  jacket: 'Jacket',
  left_sleeve: 'Left sleeve',
  right_sleeve: 'Right sleeve',
  left_pants_leg: 'Left pants leg',
  right_pants_leg: 'Right pants leg',
  hat: 'Hat',
};

module.exports = defineSubmod({
  id: 'skinLayers',
  name: 'Skin Layers',
  category: 'visual',
  description: 'Toggles the outer layers of your skin, including your cape.',
  settings: Object.fromEntries(
    Object.entries(PARTS).map(([part, label]) => [part, { type: 'boolean', label, default: true }]),
  ),

  apply(settings) {
    const options = {};
    for (const part of Object.keys(PARTS)) options[`modelPart_${part}`] = settings[part];
    return { options };
  },
});
