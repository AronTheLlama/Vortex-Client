'use strict';

/**
 * PvP Stats: kills, deaths, K/D and kill streaks, read from the game's chat log.
 *
 * Works on vanilla death messages ("Steve was slain by Alex"). Servers with custom death
 * messages (Hypixel minigames etc.) can be supported with the custom patterns below,
 * where {me} stands for your username.
 *
 * Emits 'pvp:stats' with { kills, deaths, kdr, bestStreak, session: { kills, deaths, streak } }.
 */

const path = require('path');
const { defineSubmod, escapeRegExp } = require('./_base');
const { readJson, writeJson } = require('./_store');

const KILL_PATTERNS = [
  '^\\S+ was (?:slain|shot|killed|blown up|fireballed|pummeled|doomed to fall|knocked into the void) by {me}(?:\\W|$)',
  '^\\S+ (?:fell too far and was finished by|tried to swim in lava to escape|drowned whilst trying to escape|hit the ground too hard whilst trying to escape|walked into a cactus whilst trying to escape|walked into a fire whilst fighting|was burnt to a crisp whilst fighting|was killed while trying to hurt) {me}(?:\\W|$)',
];

const DEATH_PATTERNS = [
  '^{me} (?:was (?:slain|shot|killed|blown up|fireballed|pummeled|squashed|pricked|burnt|doomed|struck|knocked|impaled)|fell |drowned|burned|blew up|hit the ground|tried to swim|suffocated|starved|withered|died|went up in flames|walked into|experienced kinetic)',
];

function compile(sources, name, ctx, label) {
  const escaped = escapeRegExp(name);
  const out = [];
  for (const src of sources) {
    if (!src) continue;
    try {
      out.push(new RegExp(src.split('{me}').join(escaped), 'i'));
    } catch (err) {
      ctx.emit('submod:warning', { id: 'pvpStats', message: `Invalid ${label} pattern ignored: ${err.message}` });
    }
  }
  return out;
}

module.exports = defineSubmod({
  id: 'pvpStats',
  name: 'PvP Stats',
  category: 'pvp',
  description:
    'Tracks your kills, deaths, K/D and kill streaks from the game log, and can notify you on streaks.',
  settings: {
    streakNotify: {
      type: 'number',
      label: 'Notify every N kills in a row',
      description: '0 turns streak notifications off.',
      min: 0,
      max: 50,
      integer: true,
      default: 0,
    },
    customKillPattern: {
      type: 'string',
      label: 'Custom kill pattern (regex)',
      description: 'Optional. Use {me} for your username, e.g. ^\\S+ was killed by {me}\\.',
      maxLength: 200,
      default: '',
    },
    customDeathPattern: {
      type: 'string',
      label: 'Custom death pattern (regex)',
      description: 'Optional. Use {me} for your username.',
      maxLength: 200,
      default: '',
    },
  },

  start(settings, ctx) {
    const file = path.join(ctx.dataDir, 'vortex-pvp-stats.json');
    const totals = { kills: 0, deaths: 0, bestStreak: 0, ...readJson(file, {}) };
    const session = { kills: 0, deaths: 0, streak: 0 };
    let name = ctx.account && ctx.account.name;
    let matchers = null;

    const snapshot = () => ({
      kills: totals.kills,
      deaths: totals.deaths,
      kdr: totals.deaths ? Math.round((totals.kills / totals.deaths) * 100) / 100 : totals.kills,
      bestStreak: totals.bestStreak,
      session: { ...session },
    });

    const record = () => {
      writeJson(file, totals);
      ctx.emit('pvp:stats', snapshot());
    };

    const build = () => ({
      kill: compile([...KILL_PATTERNS, settings.customKillPattern], name, ctx, 'kill'),
      death: compile([...DEATH_PATTERNS, settings.customDeathPattern], name, ctx, 'death'),
    });

    const onUser = (user) => {
      name = user;
      matchers = null;
    };

    const onChat = ({ text }) => {
      const me = name || ctx.logs.state.user;
      if (!me) return;
      if (!matchers) {
        name = me;
        matchers = build();
      }
      if (matchers.kill.some((re) => re.test(text))) {
        session.kills += 1;
        session.streak += 1;
        totals.kills += 1;
        totals.bestStreak = Math.max(totals.bestStreak, session.streak);
        record();
        if (settings.streakNotify > 0 && session.streak % settings.streakNotify === 0) {
          ctx.notify({ title: 'Kill streak', body: `${session.streak} kills in a row`, sound: true });
        }
      } else if (matchers.death.some((re) => re.test(text))) {
        session.deaths += 1;
        session.streak = 0;
        totals.deaths += 1;
        record();
      }
    };

    ctx.logs.on('user', onUser);
    ctx.logs.on('chat', onChat);
    return () => {
      ctx.logs.off('user', onUser);
      ctx.logs.off('chat', onChat);
    };
  },
});
