'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_SETTINGS = {
  host: '127.0.0.1',
  port: 14564,
  demoDevice: 'Full',
  autoGain: true,
  deckEnabled: true,
  streamDeckModel: 'all',
  bannerDismissed: false,
  compressorOn: true,
  eqOn: true,
  deesserOn: true,
  savedCompressorThreshold: -18,
  savedDeesser: 35,
  savedEq: null,
  savedMiniEq: null,
  streamDeck: null,
  sampleFiles: {},
  clearedSamples: {},
  windowBounds: null,
  lighting: { global: '7C3AED', accent: '22D3EE', animation: 'None' },
  controlMode: 'official',
  takeoverConfirmed: false,
  takeControlOnStart: false,
  setupSeen: false,
  leftInControl: false,
  daemonStartedByProx: false,
  restoreHotkey: 'Control+Alt+Shift+G',
};

function dataDir() {
  if (process.env.GOXLR_PROX_DATA) return process.env.GOXLR_PROX_DATA;
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'GoXLR-ProX');
  }
  return path.join(os.homedir(), '.config', 'GoXLR-ProX');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function settingsPath() {
  return path.join(dataDir(), 'settings.json');
}

function loadSettings() {
  ensureDir(dataDir());
  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    return { ...DEFAULT_SETTINGS, ...raw };
  } catch (err) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings) {
  ensureDir(dataDir());
  const next = { ...DEFAULT_SETTINGS, ...settings };
  fs.writeFileSync(settingsPath(), JSON.stringify(next, null, 2));
  return next;
}

function officialGoXLRDir() {
  return path.join(os.homedir(), 'Documents', 'GoXLR');
}

function copyTree(src, dest) {
  if (!fs.existsSync(src)) return 0;
  ensureDir(dest);
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) count += copyTree(from, to);
    else {
      fs.copyFileSync(from, to);
      count += 1;
    }
  }
  return count;
}

function importOfficialProfiles() {
  const source = officialGoXLRDir();
  const dest = path.join(dataDir(), 'imported-from-official');
  if (!fs.existsSync(source)) {
    return { ok: false, copied: 0, message: 'No official GoXLR folder was found in Documents. Nothing was changed.' };
  }
  const copied = copyTree(source, dest);
  return {
    ok: true,
    copied,
    message: `Copied ${copied} file(s) into this app's own folder. Your official GoXLR files were only read, not changed.`,
    dest,
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  dataDir,
  ensureDir,
  loadSettings,
  saveSettings,
  importOfficialProfiles,
  officialGoXLRDir,
};
