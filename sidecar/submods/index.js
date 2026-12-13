'use strict';

/**
 * Vortex submod loader.
 *
 *   const submods = require('./submods');
 *
 *   // 1) before spawning the game
 *   const prep = await submods.prepare({ config, gameDir, account, mcVersion, notify, emit });
 *   jvmArgs = submods.mergeJvmArgs([...baseJvmArgs, ...prep.jvmArgs]);
 *   gameArgs = submods.mergeGameArgs([...baseGameArgs, ...prep.gameArgs]);
 *
 *   // 2) right after spawning
 *   const runtime = submods.start({ config, gameDir, account, mcVersion, notify, emit, child });
 *
 *   // 3) for the UI
 *   submods.list(config)   // metadata + current values for every submod
 *
 * Config shape (store it wherever configManager keeps launcher settings):
 *   { submods: { fullbright: { enabled: true, settings: { gamma: 100 } }, ... } }
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const optionsFile = require('./_optionsFile');
const { LogBus } = require('./_logStream');

// Explicit list (not a directory scan) so bundlers such as pkg/esbuild pick every file up.
const SUBMODS = [
  // PvP
  require('./pvpStats'),
  require('./keybinds'),
  require('./viewBobbing'),
  // HUD
  require('./fpsDisplay'),
  require('./coordinatesDisplay'),
  require('./hudOptions'),
  require('./sessionTracker'),
  require('./mentionNotifier'),
  // Utility
  require('./fullbright'),
  require('./fovChanger'),
  require('./zoom'),
  require('./windowMode'),
  require('./quickConnect'),
  require('./screenshotHelper'),
  // Visual
  require('./graphicsTweaks'),
  require('./chatCustomizer'),
  require('./skinLayers'),
  // Performance
  require('./fpsBoost'),
  require('./ramAllocator'),
  require('./jvmTuner'),
  require('./processPriority'),
];

const REGISTRY = new Map();
for (const mod of SUBMODS) {
  if (REGISTRY.has(mod.id)) throw new Error(`Duplicate submod id: ${mod.id}`);
  REGISTRY.set(mod.id, mod);
}

const STATE_FILE = 'vortex-submods-state.json';

// ---------------------------------------------------------------------------
// Argument merging (last value wins, first position is kept)
// ---------------------------------------------------------------------------

function jvmKey(arg) {
  let m;
  if ((m = /^-Xm([sx])/.exec(arg))) return `-Xm${m[1]}`;
  if (/^-Xss/.test(arg)) return '-Xss';
  if ((m = /^-XX:[+-]?([A-Za-z0-9_]+)/.exec(arg))) return `-XX:${m[1]}`;
  if ((m = /^-D([^=]+)/.exec(arg))) return `-D${m[1]}`;
  return arg;
}

/** De-duplicates JVM flags: `-Xmx`, `-XX:+Flag` / `-XX:-Flag`, `-Dprop=...` keep only the last value. */
function mergeJvmArgs(args) {
  const out = [];
  const index = new Map();
  for (const raw of args) {
    const arg = String(raw);
    const key = jvmKey(arg);
    if (index.has(key)) out[index.get(key)] = arg;
    else {
      index.set(key, out.length);
      out.push(arg);
    }
  }
  return out;
}

/** De-duplicates `--flag value` game arguments; the last value for a flag wins. */
function mergeGameArgs(args) {
  const groups = [];
  for (let i = 0; i < args.length; i++) {
    const token = String(args[i]);
    const next = args[i + 1];
    if (token.startsWith('--') && next !== undefined && !String(next).startsWith('--')) {
      groups.push([token, String(next)]);
      i++;
    } else {
      groups.push([token]);
    }
  }
  const out = [];
  const index = new Map();
  for (const group of groups) {
    const key = group[0].startsWith('--') ? group[0] : null;
    if (key && index.has(key)) out[index.get(key)] = group;
    else {
      if (key) index.set(key, out.length);
      out.push(group);
    }
  }
  return out.flat();
}

// ---------------------------------------------------------------------------
// Context and state
// ---------------------------------------------------------------------------

function normaliseCtx(ctx) {
  if (!ctx || !ctx.gameDir) throw new Error('submods: ctx.gameDir is required');
  const emit = typeof ctx.emit === 'function' ? ctx.emit : () => {};
  const notify = typeof ctx.notify === 'function' ? ctx.notify : (n) => emit('notify', n);
  return {
    mcVersion: '1.8.9',
    account: {},
    config: {},
    ...ctx,
    emit,
    notify,
    modsDir: ctx.modsDir || path.join(ctx.gameDir, 'mods'),
    screenshotsDir: ctx.screenshotsDir || path.join(ctx.gameDir, 'screenshots'),
    dataDir: ctx.dataDir || path.join(ctx.gameDir, 'vortex'),
    system: {
      totalMemMB: Math.floor(os.totalmem() / 1048576),
      freeMemMB: Math.floor(os.freemem() / 1048576),
      cpus: os.cpus().length,
      platform: process.platform,
      ...ctx.system,
    },
  };
}

function loadState(gameDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(gameDir, STATE_FILE), 'utf8'));
    if (parsed && typeof parsed.managed === 'object' && parsed.managed) return parsed;
  } catch {
    /* first run or unreadable: start fresh */
  }
  return { version: 1, managed: {} };
}

function saveState(gameDir, state) {
  fs.mkdirSync(gameDir, { recursive: true });
  const file = path.join(gameDir, STATE_FILE);
  fs.writeFileSync(file + '.tmp', JSON.stringify(state, null, 2));
  fs.renameSync(file + '.tmp', file);
}

/** options.txt rewrites floats ("100" -> "100.0"), so compare numerically when possible. */
function sameValue(a, b) {
  const x = Number(a);
  const y = Number(b);
  if (String(a).trim() !== '' && String(b).trim() !== '' && Number.isFinite(x) && Number.isFinite(y)) {
    return Math.abs(x - y) < 1e-4;
  }
  return String(a) === String(b);
}

function enabledMods(config) {
  const entries = (config && config.submods) || {};
  return SUBMODS.filter((mod) => entries[mod.id] && entries[mod.id].enabled === true)
    .map((mod) => ({ mod, settings: mod.resolve(entries[mod.id].settings) }))
    .sort((a, b) => a.mod.priority - b.mod.priority || a.mod.id.localeCompare(b.mod.id));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Metadata + current values for every submod, ready to send to the UI. */
function list(config) {
  const entries = (config && config.submods) || {};
  return SUBMODS.map((mod) => ({
    ...mod.describe(),
    enabled: !!(entries[mod.id] && entries[mod.id].enabled === true),
    values: mod.resolve(entries[mod.id] && entries[mod.id].settings),
  }));
}

/** A complete, validated config (every submod present, every setting clamped/defaulted). */
function resolveConfig(config) {
  const entries = (config && config.submods) || {};
  const submods = {};
  for (const mod of SUBMODS) {
    const entry = entries[mod.id] || {};
    submods[mod.id] = { enabled: entry.enabled === true, settings: mod.resolve(entry.settings) };
  }
  return { ...config, submods };
}

function get(id) {
  return REGISTRY.get(id) || null;
}

/**
 * Pre-launch: runs apply() of every enabled submod, patches options.txt, and returns
 * { jvmArgs, gameArgs, warnings, applied, skipped, optionsChanged }.
 * A failing submod is skipped with a warning; it never blocks the launch.
 */
async function prepare(rawCtx) {
  const ctx = normaliseCtx(rawCtx);
  const result = { jvmArgs: [], gameArgs: [], warnings: [], applied: [], skipped: [], optionsChanged: [] };
  const desired = {};
  const jvm = [];
  const game = [];

  for (const { mod, settings } of enabledMods(ctx.config)) {
    if (!mod.supports(ctx.mcVersion)) {
      result.skipped.push({ id: mod.id, reason: `Not available on Minecraft ${ctx.mcVersion}` });
      continue;
    }
    if (typeof mod.apply !== 'function') {
      result.applied.push(mod.id);
      continue;
    }
    try {
      const effect = (await mod.apply(settings, ctx)) || {};
      Object.assign(desired, effect.options || {});
      jvm.push(...(effect.jvmArgs || []));
      game.push(...(effect.gameArgs || []));
      for (const w of effect.warnings || []) result.warnings.push(`${mod.name}: ${w}`);
      result.applied.push(mod.id);
    } catch (err) {
      result.skipped.push({ id: mod.id, reason: err.message });
      result.warnings.push(`${mod.name} was skipped: ${err.message}`);
    }
  }

  // Sync options.txt: write desired values, restore keys whose submod was switched off.
  const optionsPath = path.join(ctx.gameDir, 'options.txt');
  const state = loadState(ctx.gameDir);
  const current = optionsFile.read(optionsPath);
  const changes = { ...desired };

  for (const key of Object.keys(desired)) {
    const written = optionsFile.formatValue(desired[key]);
    if (!state.managed[key]) {
      state.managed[key] = { original: current.has(key) ? current.get(key) : null, written };
    } else {
      state.managed[key].written = written;
    }
  }
  for (const key of Object.keys(state.managed)) {
    if (key in desired) continue;
    const { original, written } = state.managed[key];
    // Only roll back if the value is still the one we wrote; otherwise the player changed it.
    if (!current.has(key) || sameValue(current.get(key), written)) changes[key] = original;
    delete state.managed[key];
  }

  if (Object.keys(changes).length) optionsFile.patch(optionsPath, changes);
  saveState(ctx.gameDir, state);

  result.optionsChanged = Object.keys(desired);
  result.jvmArgs = mergeJvmArgs(jvm);
  result.gameArgs = mergeGameArgs(game);
  return result;
}

/**
 * Post-launch: starts the runtime half of every enabled submod (log watchers, process tweaks, ...).
 * Pass `child` (the spawned process) and everything is wired up for you, including cleanup on exit.
 * Returns { bus, feed(line), write(chunk), stop() }.
 */
function start(rawCtx) {
  const ctx = normaliseCtx(rawCtx);
  const bus = new LogBus();
  const runtimeCtx = { ...ctx, logs: bus };
  const stops = [];
  let stopped = false;

  for (const { mod, settings } of enabledMods(ctx.config)) {
    if (typeof mod.start !== 'function' || !mod.supports(ctx.mcVersion)) continue;
    const fail = (err) => ctx.emit('submod:warning', { id: mod.id, message: err.message });
    try {
      const out = mod.start(settings, runtimeCtx);
      if (out && typeof out.then === 'function') {
        out.then((fn) => typeof fn === 'function' && stops.push(fn)).catch(fail);
      } else if (typeof out === 'function') {
        stops.push(out);
      }
    } catch (err) {
      fail(err);
    }
  }

  const runtime = {
    bus,
    feed: (line) => bus.feed(line),
    write: (chunk, stream) => bus.write(chunk, stream),
    stop() {
      if (stopped) return;
      stopped = true;
      bus.end();
      for (const fn of stops.splice(0)) {
        try {
          fn();
        } catch (err) {
          ctx.emit('submod:warning', { message: err.message });
        }
      }
    },
  };

  if (ctx.child) {
    bus.attach(ctx.child);
    ctx.child.once('exit', () => runtime.stop());
  }
  return runtime;
}

module.exports = { list, resolveConfig, get, prepare, start, mergeJvmArgs, mergeGameArgs, SUBMODS };
