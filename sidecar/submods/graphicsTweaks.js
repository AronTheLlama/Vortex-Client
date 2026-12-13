'use strict';

/**
 * Graphics Tweaks: fine control over the vanilla video settings.
 *
 * Every setting is applied at each launch. Defaults match vanilla 1.8.9, so enabling this
 * without changing anything resets those options to stock values. FPS Boost (priority 150)
 * overrides the options it sets on top of these.
 */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'graphicsTweaks',
  name: 'Graphics Tweaks',
  category: 'visual',
  description: 'Fancy graphics, lighting, clouds, shadows, particles, render distance and frame rate.',
  settings: {
    fancyGraphics: { type: 'boolean', label: 'Fancy graphics', default: true },
    ambientOcclusion: {
      type: 'select',
      label: 'Smooth lighting',
      options: [
        { value: 0, label: 'Off' },
        { value: 1, label: 'Minimum' },
        { value: 2, label: 'Maximum' },
      ],
      default: 2,
    },
    clouds: { type: 'boolean', label: 'Clouds', default: true },
    entityShadows: { type: 'boolean', label: 'Entity shadows', default: true },
    particles: {
      type: 'select',
      label: 'Particles',
      options: [
        { value: 0, label: 'All' },
        { value: 1, label: 'Decreased' },
        { value: 2, label: 'Minimal' },
      ],
      default: 0,
    },
    mipmapLevels: { type: 'number', label: 'Mipmap levels', min: 0, max: 4, integer: true, default: 4 },
    renderDistance: { type: 'number', label: 'Render distance (chunks)', min: 2, max: 32, integer: true, default: 12 },
    maxFps: {
      type: 'number',
      label: 'Max FPS',
      description: '260 means unlimited.',
      min: 10,
      max: 260,
      integer: true,
      default: 120,
    },
    vsync: { type: 'boolean', label: 'VSync', default: true },
    useVbo: { type: 'boolean', label: 'Use VBOs', default: false },
  },

  apply(s) {
    return {
      options: {
        fancyGraphics: s.fancyGraphics,
        ao: s.ambientOcclusion,
        clouds: s.clouds,
        entityShadows: s.entityShadows,
        particles: s.particles,
        mipmapLevels: s.mipmapLevels,
        renderDistance: s.renderDistance,
        maxFps: s.maxFps,
        enableVsync: s.vsync,
        useVbo: s.useVbo,
      },
    };
  },
});
