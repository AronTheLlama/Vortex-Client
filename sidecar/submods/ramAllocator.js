'use strict';

/**
 * Memory Allocator: sets the JVM heap (-Xmx / -Xms).
 *
 * Auto mode uses 40% of installed RAM, always leaves 2 GB for the system, and never goes past the cap
 * (1.8.9 gains little from more than 4 GB; a huge heap just makes garbage collection pauses longer).
 */

const { defineSubmod } = require('./_base');

const STEP_MB = 256;
const MIN_HEAP_MB = 1024;
const SYSTEM_RESERVE_MB = 2048;

/** 40% of RAM, minus nothing the OS needs, rounded down to 256 MB, within [1 GB, cap]. */
function autoMaxMB(totalMB, capMB) {
  const budget = Math.min(totalMB * 0.4, totalMB - SYSTEM_RESERVE_MB);
  const rounded = Math.floor(budget / STEP_MB) * STEP_MB;
  return Math.max(MIN_HEAP_MB, Math.min(rounded, capMB));
}

module.exports = defineSubmod({
  id: 'ramAllocator',
  name: 'Memory Allocator',
  category: 'performance',
  description: 'Picks a sensible Java heap size from your installed RAM, or lets you set it yourself.',
  settings: {
    mode: {
      type: 'select',
      label: 'Mode',
      options: [
        { value: 'auto', label: 'Automatic' },
        { value: 'manual', label: 'Manual' },
      ],
      default: 'auto',
    },
    autoCapMB: {
      type: 'number',
      label: 'Automatic cap (MB)',
      min: 1024,
      max: 16384,
      step: 256,
      integer: true,
      default: 4096,
    },
    maxMB: { type: 'number', label: 'Manual max (MB)', min: 512, max: 32768, step: 256, integer: true, default: 3072 },
    minMB: { type: 'number', label: 'Manual min (MB)', min: 256, max: 32768, step: 256, integer: true, default: 1024 },
    preallocate: {
      type: 'boolean',
      label: 'Reserve the full heap at start',
      description: 'Sets min = max. Avoids heap resizing, uses more memory up front.',
      default: false,
    },
  },

  apply(settings, ctx) {
    const total = ctx.system.totalMemMB;
    const warnings = [];

    let max;
    let min;
    if (settings.mode === 'manual') {
      max = settings.maxMB;
      min = Math.min(settings.minMB, max);
      if (max > total * 0.8) {
        warnings.push(`${max} MB is more than 80% of your ${total} MB of RAM and may cause swapping.`);
      }
    } else {
      max = autoMaxMB(total, settings.autoCapMB);
      min = Math.min(MIN_HEAP_MB, max);
    }
    if (settings.preallocate) min = max;

    return { jvmArgs: [`-Xmx${max}M`, `-Xms${min}M`], warnings };
  },
});
