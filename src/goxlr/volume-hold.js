'use strict';

/**
 * GoXLR volumes are bytes 0-255. Full-size motorized faders can settle a few
 * counts away from the value that was sent (126 reported as 128, 121 as 118).
 * While a commanded value is held, a nearby echo stays on the commanded byte
 * so the on-screen fader does not jump. A move larger than the settle window
 * is treated as the hardware fader and releases the hold.
 *
 * A probe that started before the command can still report the previous byte.
 * That stale read must not drop the hold. Release on a large move only after
 * a nearby echo has been seen, or after the settle grace has passed.
 */

const SETTLE_WINDOW = 8;
const SETTLE_GRACE_MS = 1500;

function clampVolume(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function createVolumeHold(options = {}) {
  const held = {};
  const now = options.now || (() => Date.now());
  const graceMs = options.graceMs == null ? SETTLE_GRACE_MS : options.graceMs;

  function command(channel, value) {
    held[channel] = { value: clampVolume(value), misses: 0, settled: false, at: now() };
    return held[channel].value;
  }

  function release(channel) {
    delete held[channel];
  }

  function clear() {
    for (const channel of Object.keys(held)) delete held[channel];
  }

  function apply(status) {
    if (!status || !status.mixers) return status;
    for (const mixer of Object.values(status.mixers)) {
      if (!mixer || !mixer.levels || !mixer.levels.volumes) continue;
      for (const [channel, hold] of Object.entries(held)) {
        const commanded = hold && typeof hold === 'object' ? hold.value : hold;
        const reported = mixer.levels.volumes[channel];
        if (reported == null) continue;
        if (Math.abs(Number(reported) - commanded) > SETTLE_WINDOW) {
          const waitingForEcho = hold && typeof hold === 'object' && !hold.settled && (now() - hold.at) < graceMs;
          if (waitingForEcho) {
            // A probe that started before the command can still show the old byte.
            mixer.levels.volumes[channel] = commanded;
            continue;
          }
          delete held[channel];
          continue;
        }
        if (hold && typeof hold === 'object') {
          hold.misses = 0;
          hold.settled = true;
        }
        mixer.levels.volumes[channel] = commanded;
      }
    }
    return status;
  }

  function snapshot() {
    return Object.fromEntries(Object.entries(held).map(([channel, hold]) => [channel, hold.value]));
  }

  return { command, release, clear, apply, snapshot, clampVolume };
}

module.exports = { createVolumeHold, clampVolume, SETTLE_WINDOW, SETTLE_GRACE_MS };
