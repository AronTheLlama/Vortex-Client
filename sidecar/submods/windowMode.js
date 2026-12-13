'use strict';

/**
 * Window Mode: windowed, borderless or fullscreen, with an exact window size.
 *
 * Borderless removes the window frame (LWJGL's undecorated flag). Set the width and height to your
 * monitor's resolution to get the usual "borderless fullscreen" look.
 */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'windowMode',
  name: 'Window Mode',
  category: 'utility',
  description: 'Starts the game windowed, borderless or fullscreen at a fixed size.',
  settings: {
    mode: {
      type: 'select',
      label: 'Mode',
      options: [
        { value: 'windowed', label: 'Windowed' },
        { value: 'borderless', label: 'Borderless' },
        { value: 'fullscreen', label: 'Fullscreen' },
      ],
      default: 'windowed',
    },
    width: { type: 'number', label: 'Width', min: 640, max: 7680, integer: true, default: 1280 },
    height: { type: 'number', label: 'Height', min: 480, max: 4320, integer: true, default: 720 },
  },

  apply(settings) {
    const size = ['--width', String(settings.width), '--height', String(settings.height)];

    if (settings.mode === 'fullscreen') {
      return { options: { fullscreen: true }, gameArgs: ['--fullscreen'] };
    }
    if (settings.mode === 'borderless') {
      return {
        options: { fullscreen: false },
        jvmArgs: ['-Dorg.lwjgl.opengl.Window.undecorated=true'],
        gameArgs: size,
      };
    }
    return { options: { fullscreen: false }, gameArgs: size };
  },
});
