'use strict';

function createMeterSmoother(options = {}) {
  const attack = options.attack == null ? 0.55 : options.attack;
  const release = options.release == null ? 0.22 : options.release;
  const holdMs = options.holdMs == null ? 450 : options.holdMs;
  const channels = {};

  function channel(name) {
    if (!channels[name]) channels[name] = { value: 0, peak: 0, peakAt: 0 };
    return channels[name];
  }

  function step(name, target, now = Date.now()) {
    const slot = channel(name);
    const goal = Math.max(0, Math.min(1, Number(target) || 0));
    const coeff = goal > slot.value ? attack : release;
    slot.value += (goal - slot.value) * coeff;
    if (goal >= slot.peak) {
      slot.peak = goal;
      slot.peakAt = now;
    } else if (now - slot.peakAt > holdMs) {
      slot.peak = Math.max(slot.value, slot.peak - 0.04);
    }
    return { level: slot.value, peak: slot.peak };
  }

  return { step, channels };
}

module.exports = { createMeterSmoother };
