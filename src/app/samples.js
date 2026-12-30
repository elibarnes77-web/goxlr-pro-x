'use strict';

const fs = require('fs');
const path = require('path');
const { dataDir } = require('./store');

const PAD_KEYS = [
  'A:TopLeft', 'A:TopRight', 'A:BottomLeft', 'A:BottomRight',
  'B:TopLeft', 'B:TopRight', 'B:BottomLeft', 'B:BottomRight',
  'C:TopLeft', 'C:TopRight', 'C:BottomLeft', 'C:BottomRight',
];

const MIME = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.webm': 'audio/webm',
};

function samplesDir() {
  const dir = path.join(dataDir(), 'samples');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function keyOf(bank, pad) {
  return `${bank}:${pad}`;
}

function resolveSample(bank, pad, settings) {
  const key = keyOf(bank, pad);
  if (settings && settings.clearedSamples && settings.clearedSamples[key]) return null;
  const custom = settings && settings.sampleFiles && settings.sampleFiles[key];
  if (!custom) return null;
  const file = path.join(samplesDir(), path.basename(custom));
  if (file.startsWith(samplesDir()) && fs.existsSync(file)) return file;
  return null;
}

function sampleUrl(bank, pad) {
  return `prox-sample://sample/${encodeURIComponent(bank)}/${encodeURIComponent(pad)}`;
}

function samplePayload(bank, pad, settings) {
  const file = resolveSample(bank, pad, settings);
  if (!file || !fs.existsSync(file)) return { ok: false, error: 'No sound is loaded on this pad.' };
  const ext = path.extname(file).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  return {
    ok: true,
    name: path.basename(file),
    mime,
    file,
    url: sampleUrl(bank, pad),
  };
}

function assignSample(bank, pad, sourcePath, settings) {
  const ext = path.extname(sourcePath).toLowerCase();
  if (!MIME[ext]) return { ok: false, error: 'Choose a WAV, MP3, OGG, M4A, or FLAC file.' };
  const official = path.join(require('os').homedir(), 'Documents', 'GoXLR');
  const resolved = path.resolve(sourcePath);
  const destName = `${bank}-${pad}${ext}`;
  const dest = path.join(samplesDir(), destName);
  fs.copyFileSync(resolved, dest);
  const sampleFiles = { ...(settings.sampleFiles || {}), [keyOf(bank, pad)]: destName };
  const clearedSamples = { ...(settings.clearedSamples || {}) };
  delete clearedSamples[keyOf(bank, pad)];
  return { ok: true, dest, sampleFiles, clearedSamples, officialUntouched: !dest.startsWith(official) };
}

function clearSample(bank, pad, settings) {
  const key = keyOf(bank, pad);
  const sampleFiles = { ...(settings.sampleFiles || {}) };
  delete sampleFiles[key];
  const clearedSamples = { ...(settings.clearedSamples || {}), [key]: true };
  return { ok: true, sampleFiles, clearedSamples };
}

function catalog(settings) {
  const out = {};
  for (const key of PAD_KEYS) {
    const [bank, pad] = key.split(':');
    out[key] = samplePayload(bank, pad, settings);
  }
  return out;
}

module.exports = {
  PAD_KEYS,
  samplesDir,
  resolveSample,
  samplePayload,
  assignSample,
  clearSample,
  catalog,
};
