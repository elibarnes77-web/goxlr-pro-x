'use strict';

const BANKS = new Set(['A', 'B', 'C']);
const BUTTONS = new Set(['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']);
const SAMPLE_COMMANDS = new Set([
  'PlayNextSample',
  'PlaySampleByIndex',
  'StopSamplePlayback',
  'RemoveSampleByIndex',
  'SetSampleStartPercent',
  'SetSampleStopPercent',
  'PlaySample',
]);

function commandName(command) {
  return typeof command === 'string' ? command : Object.keys(command || {})[0];
}

function commandArgs(command) {
  if (typeof command === 'string') return undefined;
  return command[commandName(command)];
}

function mixerFor(status, serial) {
  if (!status || !status.mixers) return null;
  if (serial && status.mixers[serial]) return status.mixers[serial];
  const first = Object.keys(status.mixers)[0];
  return first ? status.mixers[first] : null;
}

function samplerButton(status, serial, bank, button) {
  const mixer = mixerFor(status, serial);
  if (!mixer || !mixer.sampler || !mixer.sampler.banks) return null;
  if (!BANKS.has(bank) || !BUTTONS.has(button)) return null;
  const slot = mixer.sampler.banks[bank] && mixer.sampler.banks[bank][button];
  return slot || null;
}

function sampleList(slot) {
  return slot && Array.isArray(slot.samples) ? slot.samples : [];
}

/**
 * Reject Utility commands that can panic the daemon, especially sampler
 * commands against an empty bank/button. Pro X pad playback is local and
 * does not use these commands.
 */
function guardUtilityCommand(status, serial, command) {
  const name = commandName(command);
  if (!name) return { ok: false, error: 'Utility command is missing.' };
  if (!SAMPLE_COMMANDS.has(name) && name !== 'SetActiveSamplerBank') {
    return { ok: true };
  }
  const args = commandArgs(command);
  if (name === 'SetActiveSamplerBank') {
    if (!BANKS.has(args)) return { ok: false, error: `Sampler bank ${args} is not valid.` };
    return { ok: true };
  }
  const bank = Array.isArray(args) ? args[0] : null;
  const button = Array.isArray(args) ? args[1] : null;
  const slot = samplerButton(status, serial, bank, button);
  if (!slot) {
    return { ok: false, error: `Sampler slot ${bank || '?'}:${button || '?'} is not valid.` };
  }
  const samples = sampleList(slot);
  if (name === 'StopSamplePlayback') return { ok: true, samples };
  if (!samples.length) {
    return { ok: false, error: `Sampler slot ${bank}:${button} has no samples.` };
  }
  if (name === 'PlaySampleByIndex' || name === 'RemoveSampleByIndex' || name === 'SetSampleStartPercent' || name === 'SetSampleStopPercent') {
    const index = Number(args[2]);
    if (!Number.isInteger(index) || index < 0 || index >= samples.length) {
      return { ok: false, error: `Sampler index ${args[2]} is out of range for ${bank}:${button}.` };
    }
  }
  return { ok: true, samples };
}

function clampVolumeByte(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

module.exports = {
  BANKS,
  BUTTONS,
  guardUtilityCommand,
  samplerButton,
  clampVolumeByte,
  commandName,
};
