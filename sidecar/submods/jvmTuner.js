'use strict';

/**
 * JVM Tuner: garbage collector presets (G1) that cut stutter, plus optional extra flags.
 *
 * Extra flags are limited to -X, -XX and -D options. Anything that can load code or change the
 * classpath (-javaagent, -agentlib, -Xbootclasspath, -Xrun, ...) is rejected, so a shared or
 * imported profile cannot slip code into the game through this setting.
 */

const { defineSubmod } = require('./_base');

const PRESETS = {
  balanced: [
    '-XX:+UseG1GC',
    '-XX:+ParallelRefProcEnabled',
    '-XX:MaxGCPauseMillis=100',
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:G1NewSizePercent=20',
    '-XX:G1ReservePercent=20',
    '-XX:G1HeapRegionSize=16M',
  ],
  lowLatency: [
    '-XX:+UseG1GC',
    '-XX:+ParallelRefProcEnabled',
    '-XX:MaxGCPauseMillis=50',
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:G1NewSizePercent=30',
    '-XX:G1MaxNewSizePercent=40',
    '-XX:G1ReservePercent=20',
    '-XX:G1HeapRegionSize=8M',
    '-XX:InitiatingHeapOccupancyPercent=15',
  ],
};

const ALLOWED = /^-(?:X[A-Za-z]|XX:|D[A-Za-z0-9_.-]+=?)/;
// -XX:OnError / OnOutOfMemoryError run shell commands; the others read or write arbitrary files.
const DENIED =
  /^-(?:X(?:bootclasspath|run|debug|check)|XX:(?:OnError|OnOutOfMemoryError|Flags|VMOptionsFile|ErrorFile|HeapDumpPath|LogFile|SharedArchiveFile|AbortVMOnException))/i;

function sanitise(extra) {
  const accepted = [];
  const rejected = [];
  for (const arg of extra.split(/\s+/).filter(Boolean)) {
    if (ALLOWED.test(arg) && !DENIED.test(arg)) accepted.push(arg);
    else rejected.push(arg);
  }
  return { accepted, rejected };
}

module.exports = defineSubmod({
  id: 'jvmTuner',
  name: 'JVM Tuner',
  category: 'performance',
  description: 'Garbage collection presets that reduce stutter and lag spikes.',
  settings: {
    preset: {
      type: 'select',
      label: 'Preset',
      options: [
        { value: 'balanced', label: 'Balanced' },
        { value: 'lowLatency', label: 'Low latency' },
      ],
      default: 'balanced',
    },
    extraArgs: {
      type: 'string',
      label: 'Extra JVM flags',
      description: 'Space separated -X, -XX or -D flags.',
      maxLength: 500,
      default: '',
    },
  },

  apply(settings) {
    const { accepted, rejected } = sanitise(settings.extraArgs);
    const warnings = rejected.length ? [`Ignored unsupported or unsafe flags: ${rejected.join(' ')}`] : [];
    return { jvmArgs: [...PRESETS[settings.preset], ...accepted], warnings };
  },
});
