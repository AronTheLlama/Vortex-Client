'use strict';

/**
 * Screenshot Helper: watches the game's screenshots folder while the game runs.
 * Each new screenshot can be copied to another folder (with a tidy timestamped name),
 * and the launcher is told about it via the 'screenshot' event and an optional notification.
 */

const fs = require('fs');
const path = require('path');
const { defineSubmod } = require('./_base');

const SETTLE_MS = 250;
const MAX_WAIT_MS = 5000;

function stamp(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
}

/** Resolves once the file size has stopped changing (the game writes the PNG in one go, but be safe). */
function whenStable(file) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let last = -1;
    const tick = () => {
      fs.stat(file, (err, st) => {
        if (err) return reject(err);
        if (st.size > 0 && st.size === last) return resolve();
        if (Date.now() - started > MAX_WAIT_MS) return resolve();
        last = st.size;
        setTimeout(tick, SETTLE_MS);
      });
    };
    tick();
  });
}

module.exports = defineSubmod({
  id: 'screenshotHelper',
  name: 'Screenshot Helper',
  category: 'utility',
  description: 'Copies new screenshots to a folder of your choice and tells the launcher about them.',
  settings: {
    copyTo: {
      type: 'string',
      label: 'Copy screenshots to',
      description: 'Absolute folder path. Leave empty to only get notifications.',
      maxLength: 400,
      default: '',
    },
    rename: { type: 'boolean', label: 'Use timestamped file names', default: true },
    notify: { type: 'boolean', label: 'Show a notification', default: true },
  },

  start(settings, ctx) {
    const dir = ctx.screenshotsDir;
    fs.mkdirSync(dir, { recursive: true });

    const target = settings.copyTo && path.isAbsolute(settings.copyTo) ? settings.copyTo : null;
    if (settings.copyTo && !target) {
      ctx.emit('submod:warning', {
        id: 'screenshotHelper',
        message: 'The screenshot copy folder must be an absolute path, so copying is off.',
      });
    }

    const seen = new Set(fs.readdirSync(dir));
    const pending = new Set();

    const handle = async (name) => {
      try {
        const source = path.join(dir, name);
        await whenStable(source);
        let copiedTo = null;
        if (target) {
          fs.mkdirSync(target, { recursive: true });
          copiedTo = path.join(target, settings.rename ? `vortex_${stamp(new Date())}.png` : name);
          fs.copyFileSync(source, copiedTo);
        }
        ctx.emit('screenshot', { file: source, copiedTo });
        if (settings.notify) {
          ctx.notify({ title: 'Screenshot saved', body: copiedTo || source, sound: false });
        }
      } catch (err) {
        ctx.emit('submod:warning', { id: 'screenshotHelper', message: err.message });
      } finally {
        pending.delete(name);
      }
    };

    const watcher = fs.watch(dir, (event, name) => {
      if (!name || !/\.png$/i.test(name) || seen.has(name) || pending.has(name)) return;
      seen.add(name);
      pending.add(name);
      handle(name);
    });
    watcher.on('error', (err) => ctx.emit('submod:warning', { id: 'screenshotHelper', message: err.message }));

    return () => watcher.close();
  },
});
