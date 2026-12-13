'use strict';

/**
 * defineSubmod(): the one shape every submod file exports.
 *
 *   module.exports = defineSubmod({
 *     id: 'fullbright',                 // camelCase, unique
 *     name: 'Fullbright',
 *     category: 'utility',              // pvp | hud | utility | visual | performance
 *     description: '...',
 *     priority: 100,                    // lower runs first, higher wins option conflicts
 *     versions: /^1\.8(\.\d+)?$/,       // optional, defaults to 1.8.x
 *     settings: { key: { type, label, default, ... } },
 *
 *     // Runs before launch. Returns what to change:
 *     //   { options: { key: value|null }, jvmArgs: [], gameArgs: [], warnings: [] }
 *     apply(settings, ctx) {},
 *
 *     // Optional. Runs after the game process starts; may return a function that cleans up.
 *     start(settings, ctx) {},
 *   });
 *
 * Setting types: boolean, number (min/max/step/integer), select (options), string (pattern/maxLength), key.
 */

const { keyCode, keyName } = require('./_keys');

const CATEGORIES = ['pvp', 'hud', 'utility', 'visual', 'performance'];
const SETTING_TYPES = ['boolean', 'number', 'select', 'string', 'key'];
const DEFAULT_VERSIONS = /^1\.8(\.\d+)?$/;

function coerce(spec, value) {
  switch (spec.type) {
    case 'boolean': {
      if (typeof value === 'boolean') return value;
      if (value === 'true') return true;
      if (value === 'false') return false;
      return undefined;
    }
    case 'number': {
      if (value === '' || value === null || typeof value === 'boolean') return undefined;
      let n = Number(value);
      if (!Number.isFinite(n)) return undefined;
      if (spec.integer) n = Math.round(n);
      if (typeof spec.min === 'number') n = Math.max(spec.min, n);
      if (typeof spec.max === 'number') n = Math.min(spec.max, n);
      return n;
    }
    case 'select': {
      const match = spec.options.find((o) => String(o.value) === String(value));
      return match ? match.value : undefined;
    }
    case 'string': {
      if (typeof value !== 'string') return undefined;
      const s = value.trim();
      if (s.length > (spec.maxLength ?? 256)) return undefined;
      if (s !== '' && spec.pattern && !spec.pattern.test(s)) return undefined;
      return s;
    }
    case 'key': {
      const code = keyCode(value);
      return code === null ? undefined : keyName(code);
    }
    default:
      return undefined;
  }
}

function resolveSettings(specs, user) {
  const out = {};
  const given = user && typeof user === 'object' ? user : {};
  for (const [key, spec] of Object.entries(specs)) {
    const v = key in given ? coerce(spec, given[key]) : undefined;
    out[key] = v === undefined ? spec.default : v;
  }
  return out;
}

function defineSubmod(def) {
  if (!/^[a-z][A-Za-z0-9]*$/.test(def.id || '')) throw new Error(`Invalid submod id: ${def.id}`);
  const tag = `Submod "${def.id}"`;
  if (!def.name || !def.description) throw new Error(`${tag} needs a name and description`);
  if (!CATEGORIES.includes(def.category)) throw new Error(`${tag} has unknown category "${def.category}"`);
  if (typeof def.apply !== 'function' && typeof def.start !== 'function') {
    throw new Error(`${tag} needs apply() and/or start()`);
  }

  const specs = {};
  for (const [key, raw] of Object.entries(def.settings || {})) {
    if (!SETTING_TYPES.includes(raw.type)) throw new Error(`${tag}.${key}: unknown type "${raw.type}"`);
    if (raw.type === 'select' && !Array.isArray(raw.options)) throw new Error(`${tag}.${key}: select needs options`);
    const spec = { label: key, description: '', ...raw };
    if (coerce(spec, spec.default) === undefined) throw new Error(`${tag}.${key}: invalid default ${spec.default}`);
    specs[key] = spec;
  }

  const versions = def.versions || DEFAULT_VERSIONS;

  return Object.freeze({
    priority: 100,
    ...def,
    settings: specs,
    defaults: resolveSettings(specs, {}),
    resolve: (user) => resolveSettings(specs, user),
    supports: (mcVersion) => !mcVersion || versions.test(String(mcVersion)),
    /** Plain-JSON description for the UI (no functions). */
    describe() {
      return {
        id: def.id,
        name: def.name,
        category: def.category,
        description: def.description,
        runtime: typeof def.start === 'function',
        settings: Object.entries(specs).map(([key, s]) => ({
          key,
          type: s.type,
          label: s.label,
          description: s.description,
          default: s.default,
          ...(s.min !== undefined && { min: s.min }),
          ...(s.max !== undefined && { max: s.max }),
          ...(s.step !== undefined && { step: s.step }),
          ...(s.options && { options: s.options }),
          ...(s.type === 'key' && { options: require('./_keys').KEY_CHOICES }),
        })),
      };
    },
  });
}

/** Shared helper: escape text for use inside a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { defineSubmod, CATEGORIES, escapeRegExp };
