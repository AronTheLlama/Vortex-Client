'use strict';

/** Quick Connect: joins a server automatically as soon as the game finishes loading. */

const { defineSubmod } = require('./_base');

module.exports = defineSubmod({
  id: 'quickConnect',
  name: 'Quick Connect',
  category: 'utility',
  description: 'Automatically joins a server on launch.',
  settings: {
    server: {
      type: 'string',
      label: 'Server address',
      description: 'Hostname or IP, with an optional port, e.g. play.example.com or play.example.com:25566.',
      pattern: /^[A-Za-z0-9._-]{1,253}(:\d{1,5})?$/,
      maxLength: 260,
      default: '',
    },
  },

  apply(settings) {
    if (!settings.server) return {};

    const [host, rawPort] = settings.server.split(':');
    const port = rawPort ? Number(rawPort) : 25565;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { warnings: [`"${rawPort}" is not a valid port, so auto-join was skipped.`] };
    }
    return { gameArgs: ['--server', host, '--port', String(port)] };
  },
});
