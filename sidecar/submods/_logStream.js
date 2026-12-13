'use strict';

/**
 * Turns the game's stdout/stderr into typed events that log-driven submods subscribe to.
 *
 * Events:
 *   'line'          (line)                     redacted raw line
 *   'user'          (name)                     "Setting user: NAME"
 *   'chat'          ({ text, at })             "[CHAT] ..." (colour codes already stripped by the game)
 *   'connect'       ({ host, port, address, at })
 *   'singleplayer'  ({ at })
 *   'leave'         ({ previous, at })         the current server/world ended (see limitation below)
 *   'exit'          ({ at })                   the game is closing
 *
 * Limitation: vanilla 1.8.9 logs no line when you leave a multiplayer server for the main menu.
 * A multiplayer session therefore ends when you connect somewhere else, open a world, or quit.
 */

const { EventEmitter } = require('events');

const MAX_BUFFER = 64 * 1024;

const RE = {
  user: /Setting user:\s*(\S+)/,
  chat: /\[CHAT\]\s?(.*)$/,
  connect: /Connecting to ([^,]+), (\d+)\s*$/,
  integrated: /Starting integrated minecraft server version/,
  serverStop: /\[Server thread\/INFO\]: Stopping server/,
  clientStop: /\[Client thread\/INFO\]: Stopping!/,
  token: /token:[0-9a-f]{16,}(?::[0-9a-f]{16,})?/gi,
};

/** The game prints the session token on startup; never forward it. */
function redact(line) {
  return line.replace(RE.token, 'token:<hidden>');
}

class LogBus extends EventEmitter {
  constructor() {
    super();
    this.state = { user: null, mode: 'menu', server: null, since: null };
    this._buffers = new Map();
    this._ended = false;
  }

  /** Feed raw output; lines are split across chunks. `stream` keeps stdout/stderr buffers apart. */
  write(chunk, stream = 'out') {
    let buf = (this._buffers.get(stream) || '') + chunk.toString('utf8');
    let idx;
    while ((idx = buf.search(/\r?\n/)) !== -1) {
      const line = buf.slice(0, idx);
      buf = buf.slice(buf[idx] === '\r' ? idx + 2 : idx + 1);
      if (line) this.feed(line);
    }
    if (buf.length > MAX_BUFFER) buf = buf.slice(-MAX_BUFFER);
    this._buffers.set(stream, buf);
  }

  /** Feed one complete line (use this if your launcher already reads the game's output line by line). */
  feed(rawLine) {
    const line = redact(rawLine);
    const at = Date.now();
    this.emit('line', line);

    let m;
    if ((m = RE.user.exec(line))) {
      this.state.user = m[1];
      this.emit('user', m[1]);
      return;
    }
    if ((m = RE.chat.exec(line))) {
      this.emit('chat', { text: m[1], at });
      return;
    }
    if ((m = RE.connect.exec(line))) {
      this._leave(at);
      const host = m[1].trim();
      const port = Number(m[2]);
      this.state = { ...this.state, mode: 'multiplayer', server: { host, port }, since: at };
      this.emit('connect', { host, port, address: `${host}:${port}`, at });
      return;
    }
    if (RE.integrated.test(line)) {
      this._leave(at);
      this.state = { ...this.state, mode: 'singleplayer', server: null, since: at };
      this.emit('singleplayer', { at });
      return;
    }
    if (RE.serverStop.test(line)) {
      if (this.state.mode === 'singleplayer') this._leave(at);
      return;
    }
    if (RE.clientStop.test(line)) {
      this.end();
    }
  }

  /** Call when the game process exits (safe to call more than once). */
  end() {
    if (this._ended) return;
    this._ended = true;
    const at = Date.now();
    this._leave(at);
    this.emit('exit', { at });
  }

  /** Hooks a spawned child process: stdout/stderr go to the parser, exit closes the bus. */
  attach(child) {
    if (child.stdout) child.stdout.on('data', (d) => this.write(d, 'out'));
    if (child.stderr) child.stderr.on('data', (d) => this.write(d, 'err'));
    child.once('exit', () => this.end());
    return this;
  }

  _leave(at) {
    if (this.state.mode === 'menu') return;
    const previous = { mode: this.state.mode, server: this.state.server, since: this.state.since };
    this.state = { ...this.state, mode: 'menu', server: null, since: null };
    this.emit('leave', { previous, at });
  }
}

module.exports = { LogBus, redact };
