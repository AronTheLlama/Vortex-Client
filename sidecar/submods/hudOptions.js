'use strict';

/**
 * HUD Options: the vanilla HUD settings that matter in PvP, applied on every launch.
 *
 * "Item details" turns on advanced tooltips (item IDs and durability), the closest thing
 * to armor/durability info that vanilla 1.8.9 has without an in-game mod.
 */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'hudOptions',
  name: 'HUD Options',
  category: 'hud',
  description: 'GUI scale, held-item names, durability tooltips and reduced debug info.',
  settings: {
    guiScale: {
      type: 'select',
      label: 'GUI scale',
      options: [
        { value: 0, label: 'Auto' },
        { value: 1, label: 'Small' },
        { value: 2, label: 'Normal' },
        { value: 3, label: 'Large' },
      ],
      default: 0,
    },
    heldItemTooltips: { type: 'boolean', label: 'Show held item name', default: true },
    advancedItemTooltips: {
      type: 'boolean',
      label: 'Item details (IDs and durability)',
      description: 'Same as pressing F3+H in game.',
      default: false,
    },
    reducedDebugInfo: { type: 'boolean', label: 'Reduced debug info', default: false },
  },

  apply(settings) {
    return {
      options: {
        guiScale: settings.guiScale,
        heldItemTooltips: settings.heldItemTooltips,
        advancedItemTooltips: settings.advancedItemTooltips,
        reducedDebugInfo: settings.reducedDebugInfo,
      },
    };
  },
});
