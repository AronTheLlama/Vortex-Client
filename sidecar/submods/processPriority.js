'use strict';

/**
 * Process Priority: raises the game's CPU priority once it is running, so background apps
 * (browsers, recorders, launchers) compete less with it.
 *
 * Works on Windows. On Linux/macOS, raising priority above normal needs elevated rights; the
 * submod reports that as a warning instead of failing.
 */

const os = require('os');
const { defineSubmod } = require('./_base');

const LEVELS = {
  normal: os.constants.priority.PRIORITY_NORMAL,
  aboveNormal: os.constants.priority.PRIORITY_ABOVE_NORMAL,
  high: os.constants.priority.PRIORITY_HIGH,
};

module.exports = defineSubmod({
  id: 'processPriority',
  name: 'Process Priority',
  category: 'performance',
  description: 'Gives the game a higher CPU priority than background programs.',
  settings: {
    level: {
      type: 'select',
      label: 'Priority',
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'aboveNormal', label: 'Above normal' },
        { value: 'high', label: 'High' },
      ],
      default: 'aboveNormal',
    },
  },

  start(settings, ctx) {
    const pid = ctx.child && ctx.child.pid;
    if (!pid) {
      ctx.emit('submod:warning', { id: 'processPriority', message: 'No game process to adjust.' });
      return undefined;
    }
    try {
      os.setPriority(pid, LEVELS[settings.level]);
    } catch (err) {
      ctx.emit('submod:warning', {
        id: 'processPriority',
        message: `Could not change process priority: ${err.message}`,
      });
    }
    return undefined;
  },
});
