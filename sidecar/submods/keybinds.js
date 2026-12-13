'use strict';

/**
 * Keybinds: rebind core PvP keys from the launcher so they are the same on every launch.
 *
 * Note: vanilla 1.8.9 has no "toggle sprint" option. This submod only changes which key
 * you hold; a toggle needs an in-game mod.
 */

const { defineSubmod } = require('./_base');
const { keyCode } = require('./_keys');

const BINDINGS = {
  sprint: 'key_key.sprint',
  sneak: 'key_key.sneak',
  perspective: 'key_key.togglePerspective',
  drop: 'key_key.drop',
  screenshot: 'key_key.screenshot',
  fullscreen: 'key_key.fullscreen',
};

const MODERN_KEY_NAMES = {
  ESC: 'escape', ENTER: 'enter', LCTRL: 'left.control', RCTRL: 'right.control',
  LSHIFT: 'left.shift', RSHIFT: 'right.shift', LALT: 'left.alt', RALT: 'right.alt',
  SPACE: 'space', TAB: 'tab', BACKSPACE: 'backspace', DELETE: 'delete', INSERT: 'insert',
  HOME: 'home', END: 'end', PAGEUP: 'page.up', PAGEDOWN: 'page.down',
  UP: 'up', DOWN: 'down', LEFT: 'left', RIGHT: 'right',
  MINUS: 'minus', EQUALS: 'equal', LBRACKET: 'left.bracket', RBRACKET: 'right.bracket',
  SEMICOLON: 'semicolon', APOSTROPHE: 'apostrophe', GRAVE: 'grave.accent',
  BACKSLASH: 'backslash', COMMA: 'comma', PERIOD: 'period', SLASH: 'slash',
};

function modernKeybind(name) {
  const normalized = String(name || '').toUpperCase();
  if (normalized === 'NONE') return 'key.keyboard.unknown';
  if (/^[A-Z0-9]$/.test(normalized)) return `key.keyboard.${normalized.toLowerCase()}`;
  if (/^F(?:[1-9]|1[0-2])$/.test(normalized)) return `key.keyboard.${normalized.toLowerCase()}`;
  if (normalized.startsWith('MOUSE_')) return `key.mouse.${({ MOUSE_LEFT:'left', MOUSE_RIGHT:'right', MOUSE_MIDDLE:'middle', MOUSE_4:'4', MOUSE_5:'5' })[normalized]}`;
  const value = MODERN_KEY_NAMES[normalized];
  return value ? `key.keyboard.${value}` : 'key.keyboard.unknown';
}

module.exports = defineSubmod({
  id: 'keybinds',
  name: 'Keybinds',
  category: 'pvp',
  description: 'Rebinds sprint, sneak, perspective, drop, screenshot and fullscreen at every launch.',
  versions: /^1\.(?:8(?:\.\d+)?|20(?:\.\d+)*)$/,
  settings: {
    sprint: { type: 'key', label: 'Sprint', default: 'LCTRL' },
    sneak: { type: 'key', label: 'Sneak', default: 'LSHIFT' },
    perspective: { type: 'key', label: 'Change perspective', default: 'F5' },
    drop: { type: 'key', label: 'Drop item', default: 'Q' },
    screenshot: { type: 'key', label: 'Screenshot', default: 'F2' },
    fullscreen: { type: 'key', label: 'Fullscreen', default: 'F11' },
  },

  apply(settings, ctx) {
    const modern = /^1\.20(?:\.|$)/.test(String(ctx?.mcVersion || ''));
    const options = {};
    const used = new Map();
    const warnings = [];

    for (const [setting, optionKey] of Object.entries(BINDINGS)) {
      const code = keyCode(settings[setting]);
      options[optionKey] = modern ? modernKeybind(keyName(code)) : code;
      if (code === 0) continue;
      if (used.has(code)) {
        warnings.push(`"${settings[setting]}" is bound to both ${used.get(code)} and ${setting}.`);
      } else {
        used.set(code, setting);
      }
    }
    return { options, warnings };
  },
});
