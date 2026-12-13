'use strict';

/**
 * LWJGL 2 key codes, as stored by Minecraft 1.8.9 in options.txt
 * (e.g. `key_key.sprint:29`). Negative values are mouse buttons.
 */

const KEYS = { NONE: 0 };

// Letters (LWJGL keyboard rows)
'QWERTYUIOP'.split('').forEach((k, i) => (KEYS[k] = 16 + i));
'ASDFGHJKL'.split('').forEach((k, i) => (KEYS[k] = 30 + i));
'ZXCVBNM'.split('').forEach((k, i) => (KEYS[k] = 44 + i));

// Digits: 1-9 are 2-10, 0 is 11
'1234567890'.split('').forEach((k, i) => (KEYS[k] = 2 + i));

// Function keys
for (let i = 1; i <= 10; i++) KEYS[`F${i}`] = 58 + i;
KEYS.F11 = 87;
KEYS.F12 = 88;

Object.assign(KEYS, {
  ESC: 1,
  MINUS: 12,
  EQUALS: 13,
  BACKSPACE: 14,
  TAB: 15,
  LBRACKET: 26,
  RBRACKET: 27,
  ENTER: 28,
  LCTRL: 29,
  SEMICOLON: 39,
  APOSTROPHE: 40,
  GRAVE: 41,
  LSHIFT: 42,
  BACKSLASH: 43,
  COMMA: 51,
  PERIOD: 52,
  SLASH: 53,
  RSHIFT: 54,
  LALT: 56,
  SPACE: 57,
  CAPSLOCK: 58,
  HOME: 199,
  UP: 200,
  PAGEUP: 201,
  LEFT: 203,
  RIGHT: 205,
  END: 207,
  DOWN: 208,
  PAGEDOWN: 209,
  INSERT: 210,
  DELETE: 211,
  RCTRL: 157,
  RALT: 184,
  MOUSE_LEFT: -100,
  MOUSE_RIGHT: -99,
  MOUSE_MIDDLE: -98,
  MOUSE_4: -97,
  MOUSE_5: -96,
});

const BY_CODE = new Map();
for (const [name, code] of Object.entries(KEYS)) {
  if (!BY_CODE.has(code)) BY_CODE.set(code, name);
}

/** 'LCTRL' | 'lctrl' | 29 | '29' -> 29, or null if unknown. */
function keyCode(input) {
  if (typeof input === 'number' && BY_CODE.has(input)) return input;
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const upper = trimmed.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(KEYS, upper)) return KEYS[upper];
  if (/^-?\d+$/.test(trimmed) && BY_CODE.has(Number(trimmed))) return Number(trimmed);
  return null;
}

/** 29 -> 'LCTRL', or null if unknown. */
function keyName(code) {
  return BY_CODE.get(code) ?? null;
}

/** For settings UIs: [{ value: 'LCTRL', label: 'LCTRL' }, ...] */
const KEY_CHOICES = Object.keys(KEYS).map((name) => ({ value: name, label: name }));

module.exports = { KEYS, keyCode, keyName, KEY_CHOICES };
