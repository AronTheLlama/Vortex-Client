'use strict';

/**
 * FPS Boost: one-click performance presets for the vanilla video settings.
 *
 * Runs after Graphics Tweaks (priority 150), so its presets win where both set the same option.
 * Pair it with Memory Allocator and JVM Tuner for the full effect.
 */

const { defineSubmod } = require('./_base');

const PRESETS = {
  balanced: {
    particles: 1,
    entityShadows: false,
    clouds: false,
    useVbo: true,
  },
  max: {
    particles: 2,
    entityShadows: false,
    clouds: false,
    fancyGraphics: false,
    ao: 0,
    mipmapLevels: 0,
    useVbo: true,
    enableVsync: false,
    maxFps: 260,
    renderDistance: 8,
  },
};

module.exports = defineSubmod({
  id: 'fpsBoost',
  name: 'FPS Boost',
  category: 'performance',
  description: 'Applies a performance preset to the video settings: fewer particles, no shadows or clouds, VBOs on.',
  priority: 150,
  settings: {
    level: {
      type: 'select',
      label: 'Preset',
      description: 'Max also turns off fancy graphics, smooth lighting and VSync and lowers render distance to 8.',
      options: [
        { value: 'balanced', label: 'Balanced' },
        { value: 'max', label: 'Maximum FPS' },
      ],
      default: 'balanced',
    },
  },

  apply(settings) {
    return { options: { ...PRESETS[settings.level] } };
  },
});
