'use strict';

/**
 * Mention Notifier: desktop notification when someone says your name (or a keyword) in chat,
 * so you can alt-tab away and still catch it.
 *
 * Needs ctx.notify({ title, body, sound }) from the launcher (systemIntegration.js is a good home).
 * Without it, the notification is emitted as a 'notify' event instead.
 */

const { defineSubmod, escapeRegExp } = require('./_base');

module.exports = defineSubmod({
  id: 'mentionNotifier',
  name: 'Mention Notifier',
  category: 'hud',
  description: 'Sends a desktop notification when your name or a keyword shows up in chat.',
  settings: {
    includeUsername: { type: 'boolean', label: 'Notify on my username', default: true },
    keywords: {
      type: 'string',
      label: 'Extra keywords',
      description: 'Comma separated, e.g. "party, trade, ban".',
      maxLength: 200,
      default: '',
    },
    cooldownSeconds: {
      type: 'number',
      label: 'Cooldown (seconds)',
      min: 0,
      max: 120,
      integer: true,
      default: 5,
    },
    sound: { type: 'boolean', label: 'Play a sound', default: true },
  },

  start(settings, ctx) {
    const keywords = settings.keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 20);
    let lastAt = 0;
    let name = ctx.account && ctx.account.name;
    let cache = null;

    const build = () => {
      const words = [...keywords];
      if (settings.includeUsername && name) words.push(name);
      if (!words.length) return null;
      const alternation = words.map(escapeRegExp).join('|');
      return {
        mention: new RegExp(`(?<![A-Za-z0-9_])(?:${alternation})(?![A-Za-z0-9_])`, 'i'),
        // "<Name> hi", "Name: hi", "[VIP] Name: hi" are your own messages
        own: name
          ? new RegExp(`^(?:\\[[^\\]]{1,24}\\]\\s*)*<?${escapeRegExp(name)}>?[:\\s]`, 'i')
          : null,
      };
    };

    const onUser = (user) => {
      name = user;
      cache = null;
    };

    const onChat = ({ text, at }) => {
      name = name || ctx.logs.state.user;
      cache ||= build();
      if (!cache || !cache.mention.test(text)) return;
      if (cache.own && cache.own.test(text)) return;
      if (at - lastAt < settings.cooldownSeconds * 1000) return;
      lastAt = at;
      const body = text.length > 200 ? `${text.slice(0, 197)}...` : text;
      ctx.notify({ title: 'Vortex: chat mention', body, sound: settings.sound });
      ctx.emit('chat:mention', { text: body, at });
    };

    ctx.logs.on('user', onUser);
    ctx.logs.on('chat', onChat);
    return () => {
      ctx.logs.off('user', onUser);
      ctx.logs.off('chat', onChat);
    };
  },
});
