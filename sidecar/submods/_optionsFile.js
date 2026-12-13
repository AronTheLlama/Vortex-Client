'use strict';

/**
 * Safe reader/patcher for Minecraft's options.txt (`key:value` per line).
 *
 * - Unknown keys and line order are preserved.
 * - A one-time backup is written next to the file (options.txt.vortex-backup).
 * - Writes are atomic (temp file + rename).
 * - A `null` value in a patch removes that key.
 */

const fs = require('fs');
const path = require('path');

const BACKUP_SUFFIX = '.vortex-backup';
const TMP_SUFFIX = '.vortex-tmp';

function splitLines(text) {
  if (text === '') return { lines: [], eol: '\n', endsWithEol: false };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const endsWithEol = text.endsWith('\n');
  const lines = text.split(/\r?\n/);
  if (endsWithEol) lines.pop();
  return { lines, eol, endsWithEol };
}

function parseLine(line) {
  const i = line.indexOf(':');
  if (i <= 0) return null;
  return { key: line.slice(0, i), value: line.slice(i + 1) };
}

/** Number formatting that Java's parseInt/parseFloat both accept. */
function formatValue(value) {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`Non-finite option value: ${value}`);
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
  }
  return String(value);
}

/** Returns a Map of key -> raw string value ({} if the file does not exist). */
function read(file) {
  const map = new Map();
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return map;
    throw err;
  }
  for (const line of splitLines(text).lines) {
    const parsed = parseLine(line);
    if (parsed) map.set(parsed.key, parsed.value);
  }
  return map;
}

/**
 * Applies `changes` ({ key: value | null }) to the file.
 * Returns { changed, previous } where previous maps each touched key to its old raw value (or null).
 */
function patch(file, changes) {
  const keys = Object.keys(changes);
  let original = '';
  let existed = true;
  try {
    original = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    existed = false;
  }

  const { lines, eol, endsWithEol } = splitLines(original);
  const previous = {};
  const handled = new Set();
  const out = [];

  for (const line of lines) {
    const parsed = parseLine(line);
    if (!parsed || !keys.includes(parsed.key)) {
      out.push(line);
      continue;
    }
    if (handled.has(parsed.key)) continue; // drop duplicate lines for managed keys
    handled.add(parsed.key);
    previous[parsed.key] = parsed.value;
    const next = changes[parsed.key];
    if (next === null) continue; // delete
    out.push(`${parsed.key}:${formatValue(next)}`);
  }

  for (const key of keys) {
    if (handled.has(key)) continue;
    previous[key] = null;
    if (changes[key] === null) continue;
    out.push(`${key}:${formatValue(changes[key])}`);
  }

  const text = out.length ? out.join(eol) + (existed && !endsWithEol && lines.length ? '' : eol) : '';
  if (existed && text === original) return { changed: false, previous };

  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (existed && !fs.existsSync(file + BACKUP_SUFFIX)) {
    fs.copyFileSync(file, file + BACKUP_SUFFIX);
  }
  const tmp = file + TMP_SUFFIX;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
  return { changed: true, previous };
}

module.exports = { read, patch, formatValue, BACKUP_SUFFIX };
