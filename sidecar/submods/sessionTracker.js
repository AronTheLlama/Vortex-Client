'use strict';

/**
 * Session Tracker: total playtime, plus time and joins per server, read from the game log.
 *
 * Accuracy note: vanilla 1.8.9 prints no log line when you leave a multiplayer server for the
 * main menu, so a server session runs until you join somewhere else, open a world, or quit.
 *
 * Data is stored in <dataDir>/vortex-playtime.json.
 * Emits 'session:connect', 'session:leave' and 'session:end' for the launcher UI / Discord RPC.
 */

const path = require('path');
const { defineSubmod } = require('./_base');
const { readJson, writeJson } = require('./_store');

const EMPTY = () => ({
  launches: 0,
  totalSeconds: 0,
  singleplayer: { seconds: 0, joins: 0 },
  servers: {},
});

module.exports = defineSubmod({
  id: 'sessionTracker',
  name: 'Session Tracker',
  category: 'hud',
  description: 'Keeps total playtime and per-server time and join counts.',
  settings: {
    trackSingleplayer: { type: 'boolean', label: 'Track singleplayer worlds', default: true },
    maxServers: {
      type: 'number',
      label: 'Servers to remember',
      min: 10,
      max: 500,
      integer: true,
      default: 100,
    },
  },

  start(settings, ctx) {
    const file = path.join(ctx.dataDir, 'vortex-playtime.json');
    const data = { ...EMPTY(), ...readJson(file, {}) };
    data.singleplayer = { seconds: 0, joins: 0, ...data.singleplayer };
    data.servers = data.servers && typeof data.servers === 'object' ? data.servers : {};
    data.launches += 1;
    const launchedAt = Date.now();

    const prune = () => {
      const entries = Object.entries(data.servers);
      if (entries.length <= settings.maxServers) return;
      entries.sort((a, b) => (b[1].lastPlayed || 0) - (a[1].lastPlayed || 0));
      data.servers = Object.fromEntries(entries.slice(0, settings.maxServers));
    };

    const save = () => {
      prune();
      writeJson(file, data);
    };

    const onConnect = ({ address, at }) => {
      const entry = (data.servers[address] ||= { seconds: 0, joins: 0, lastPlayed: 0 });
      entry.joins += 1;
      entry.lastPlayed = at;
      save();
      ctx.emit('session:connect', { address });
    };

    const onSingleplayer = () => {
      if (settings.trackSingleplayer) data.singleplayer.joins += 1;
    };

    const onLeave = ({ previous, at }) => {
      const seconds = Math.max(0, Math.round((at - previous.since) / 1000));
      if (previous.mode === 'multiplayer' && previous.server) {
        const address = `${previous.server.host}:${previous.server.port}`;
        const entry = (data.servers[address] ||= { seconds: 0, joins: 0, lastPlayed: 0 });
        entry.seconds += seconds;
        entry.lastPlayed = at;
        ctx.emit('session:leave', { address, seconds });
      } else if (previous.mode === 'singleplayer' && settings.trackSingleplayer) {
        data.singleplayer.seconds += seconds;
        ctx.emit('session:leave', { address: 'singleplayer', seconds });
      }
      save();
    };

    const onExit = ({ at }) => {
      data.totalSeconds += Math.max(0, Math.round((at - launchedAt) / 1000));
      save();
      ctx.emit('session:end', { totalSeconds: data.totalSeconds, launches: data.launches });
    };

    ctx.logs.on('connect', onConnect);
    ctx.logs.on('singleplayer', onSingleplayer);
    ctx.logs.on('leave', onLeave);
    ctx.logs.on('exit', onExit);
    save();

    return () => {
      ctx.logs.off('connect', onConnect);
      ctx.logs.off('singleplayer', onSingleplayer);
      ctx.logs.off('leave', onLeave);
      ctx.logs.off('exit', onExit);
    };
  },
});
