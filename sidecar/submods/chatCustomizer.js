'use strict';

/**
 * Chat Customizer: chat size, opacity and behaviour. Sliders are 0-1, as in the game.
 * Defaults match vanilla 1.8.9.
 */

const { defineSubmod } = require('./_base');

const slider = (label, def, description = '') => ({
  type: 'number',
  label,
  description,
  min: 0,
  max: 1,
  step: 0.01,
  default: def,
});

module.exports = defineSubmod({
  id: 'chatCustomizer',
  name: 'Chat Customizer',
  category: 'visual',
  description: 'Chat opacity, scale, width, height, colours and link handling.',
  settings: {
    opacity: slider('Opacity', 1),
    scale: slider('Scale', 1),
    width: slider('Width', 1),
    heightFocused: slider('Height (chat open)', 1),
    heightUnfocused: slider('Height (chat closed)', 0.44140625),
    colors: { type: 'boolean', label: 'Chat colours', default: true },
    links: { type: 'boolean', label: 'Clickable links', default: true },
    linkPrompt: { type: 'boolean', label: 'Ask before opening links', default: true },
  },

  apply(s) {
    return {
      options: {
        chatOpacity: s.opacity,
        chatScale: s.scale,
        chatWidth: s.width,
        chatHeightFocused: s.heightFocused,
        chatHeightUnfocused: s.heightUnfocused,
        chatColors: s.colors,
        chatLinks: s.links,
        chatLinksPrompt: s.linkPrompt,
      },
    };
  },
});
