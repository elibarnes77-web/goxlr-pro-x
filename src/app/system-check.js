'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { officialAppPath, officialCandidates, utilitySearchDirs, regQuery } = require('./discover');
const { findDaemon } = require('./control');

const DOWNLOADS = {
  official: 'https://www.tc-helicon.com/downloads.html',
  utility: 'https://github.com/GoXLR-on-Linux/goxlr-utility/releases',
  streamdeck: 'https://www.elgato.com/us/en/s/downloads',
  obs: 'https://obsproject.com/',
};

const UNINSTALL_ROOTS = [
  'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
];

function exists(file) {
  try {
    return Boolean(file) && fs.existsSync(file);
  } catch (err) {
    return false;
  }
}

function programRoots(env = process.env) {
  return [env['ProgramFiles(x86)'], env.ProgramFiles, env.ProgramW6432, env.LOCALAPPDATA].filter(Boolean);
}

function pathEntries(env = process.env) {
  return String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
}

function findOnPath(names, env = process.env) {
  for (const dir of pathEntries(env)) {
    for (const name of names) {
      const file = path.join(dir, name);
      if (exists(file)) return file;
    }
  }
  return '';
}

function readFixture() {
  const file = process.env.GOXLR_PROX_SYSTEM_FIXTURE;
  if (!file) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return {};
  }
}

function fixtureItem(fixture, id) {
  if (!fixture || !fixture[id]) return null;
  const item = fixture[id];
  const found = {
    installed: Boolean(item.installed),
    running: Boolean(item.running),
    version: item.version || '',
    path: item.path || '',
  };
  if (id === 'utility') {
    found.daemonRunning = item.daemonRunning == null ? Boolean(item.running) : Boolean(item.daemonRunning);
  }
  return found;
}

let uninstallCache = { at: 0, entries: [] };

function parseUninstallDump(text) {
  const entries = [];
  let current = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^HKEY_/i.test(line) || /^HKLM\\/i.test(line) || /^HKCU\\/i.test(line)) {
      if (current && current.name) entries.push(current);
      current = { key: line, name: '', version: '', location: '' };
      continue;
    }
    if (!current) continue;
    const match = line.match(/^(DisplayName|DisplayVersion|InstallLocation)\s+REG_\w+\s+(.*)$/i);
    if (!match) continue;
    const value = match[2].trim().replace(/^"|"$/g, '');
    if (/^DisplayName$/i.test(match[1])) current.name = value;
    else if (/^DisplayVersion$/i.test(match[1])) current.version = value;
    else current.location = value;
  }
  if (current && current.name) entries.push(current);
  return entries;
}

function uninstallEntries() {
  if (process.platform !== 'win32') return [];
  if (Date.now() - uninstallCache.at < 4000) return uninstallCache.entries;
  const entries = [];
  for (const root of UNINSTALL_ROOTS) {
    try {
      const out = execFileSync('reg', ['query', root, '/s'], {
        timeout: 2500,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024,
      });
      entries.push(...parseUninstallDump(out));
    } catch (err) {
      // A missing uninstall root is treated as no matching apps.
    }
  }
  uninstallCache = { at: Date.now(), entries };
  return entries;
}

function matchUninstall(entries, pattern) {
  return entries.find((entry) => pattern.test(entry.name)) || null;
}

function officialUninstall(entries) {
  return entries.find((entry) => /goxlr/i.test(entry.name) && !/utility|pro\s*x/i.test(entry.name)) || null;
}

let processCache = { at: 0, names: [] };

function processNames() {
  if (Date.now() - processCache.at < 800) return processCache.names;
  let names = [];
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist', ['/FO', 'CSV', '/NH'], {
        timeout: 1200,
        windowsHide: true,
        encoding: 'utf8',
      });
      names = String(out).split(/\r?\n/).map((line) => {
        const match = line.match(/^"([^"]+)"/);
        return match ? match[1].toLowerCase() : '';
      }).filter(Boolean);
    } else {
      const out = execFileSync('ps', ['-A', '-o', 'comm='], { timeout: 800, encoding: 'utf8' });
      names = String(out).split(/\r?\n/).map((line) => line.trim().toLowerCase()).filter(Boolean);
    }
  } catch (err) {
    names = [];
  }
  processCache = { at: Date.now(), names };
  return names;
}

function processRunning(images, names = processNames()) {
  return images.some((image) => {
    const needle = String(image).toLowerCase();
    const bare = needle.replace(/\.exe$/i, '');
    return names.some((name) => name === needle || name === bare || name.includes(bare));
  });
}

function firstExisting(files) {
  return files.find((file) => exists(file)) || '';
}

function officialInstall(entries, env) {
  const listed = officialUninstall(entries);
  const version = listed ? listed.version : '';
  const fromDiscover = officialAppPath();
  if (fromDiscover) return { path: fromDiscover, version };
  if (listed && listed.location) {
    const exe = path.join(listed.location, 'GoXLR App.exe');
    if (exists(exe) || exists(listed.location)) return { path: exists(exe) ? exe : listed.location, version };
  }
  const candidates = officialCandidates();
  const found = candidates.find((file) => exists(file));
  if (found) return { path: found, version };
  const driver = firstExisting(programRoots(env).flatMap((root) => [
    path.join(root, 'TC-Helicon', 'GOXLR', 'GoXLRAudioCplApp.exe'),
    path.join(root, 'TC-Helicon', 'GoXLR', 'GoXLR App.exe'),
  ]));
  if (driver) return { path: driver, version };
  const onPath = findOnPath(['GoXLR App.exe', 'GoXLRApp.exe'], env);
  if (onPath) return { path: onPath, version };
  if (listed) return { path: listed.location || listed.name, version };
  return { path: '', version: '' };
}

function utilityInstall(entries, env) {
  const listed = matchUninstall(entries, /goxlr utility/i);
  const version = listed ? listed.version : '';
  const daemon = findDaemon(utilitySearchDirs());
  if (daemon) return { path: daemon.exe, version, dir: daemon.dir };
  if (listed && listed.location && exists(listed.location)) {
    return { path: listed.location, version, dir: listed.location };
  }
  const onPath = findOnPath(['goxlr-daemon.exe', 'GoXLR Utility.exe'], env);
  if (onPath) return { path: onPath, version, dir: path.dirname(onPath) };
  if (listed) return { path: listed.location || '', version, dir: listed.location || '' };
  return { path: '', version: '', dir: '' };
}

function streamDeckInstall(entries, env) {
  const listed = matchUninstall(entries, /stream deck/i);
  const candidates = [];
  if (env.GOXLR_PROX_STREAMDECK_EXE) candidates.push(env.GOXLR_PROX_STREAMDECK_EXE);
  for (const root of programRoots(env)) {
    candidates.push(path.join(root, 'Elgato', 'StreamDeck', 'StreamDeck.exe'));
    candidates.push(path.join(root, 'Programs', 'Elgato', 'StreamDeck', 'StreamDeck.exe'));
  }
  if (listed && listed.location) candidates.push(path.join(listed.location, 'StreamDeck.exe'), listed.location);
  const found = firstExisting(candidates) || findOnPath(['StreamDeck.exe'], env);
  if (found) return { path: found, version: listed ? listed.version : '' };
  if (listed) return { path: listed.location || '', version: listed.version };
  return { path: '', version: '' };
}

function obsInstall(entries, env) {
  const listed = matchUninstall(entries, /^obs studio/i) || matchUninstall(entries, /\bobs\b/i);
  const candidates = [];
  if (env.GOXLR_PROX_OBS_EXE) candidates.push(env.GOXLR_PROX_OBS_EXE);
  for (const root of programRoots(env)) {
    candidates.push(path.join(root, 'obs-studio', 'bin', '64bit', 'obs64.exe'));
    candidates.push(path.join(root, 'obs-studio', 'bin', '32bit', 'obs32.exe'));
  }
  if (listed && listed.location) {
    candidates.push(path.join(listed.location, 'bin', '64bit', 'obs64.exe'), listed.location);
  }
  const found = firstExisting(candidates) || findOnPath(['obs64.exe', 'obs32.exe', 'obs.exe'], env);
  if (found) return { path: found, version: listed ? listed.version : '' };
  if (listed) return { path: listed.location || '', version: listed.version };
  return { path: '', version: '' };
}

function labelFor(item) {
  if (item.running) return item.version ? `Running (${item.version})` : 'Running';
  if (item.installed) return item.version ? `Installed (${item.version})` : 'Installed';
  return 'Not found';
}

function describe(id, title, required, found, running, extra) {
  const item = {
    id,
    title,
    required: Boolean(required),
    installed: Boolean(found.path || found.installed),
    running: Boolean(running),
    version: found.version || '',
    path: found.path || '',
    download: DOWNLOADS[id],
    detail: extra || '',
  };
  if (id === 'utility' && found.daemonRunning != null) item.daemonRunning = Boolean(found.daemonRunning);
  item.status = labelFor(item);
  if (id === 'utility' && item.installed && item.daemonRunning === false) {
    item.detail = item.detail || 'Daemon not running. Pro X can start it.';
  }
  return item;
}

let scanCache = null;
let scanCacheAt = 0;
let scanCacheKey = '';

function scanKey() {
  const fixture = process.env.GOXLR_PROX_SYSTEM_FIXTURE || '';
  let stamp = '';
  if (fixture) {
    try { stamp = String(fs.statSync(fixture).mtimeMs); } catch (err) { stamp = 'missing'; }
  }
  return [
    fixture,
    stamp,
    process.env.PATH || '',
    process.env.GOXLR_PROX_UTILITY_DIR || '',
    process.env.GOXLR_PROX_OFFICIAL_EXE || '',
    process.env.GOXLR_PROX_STREAMDECK_EXE || '',
    process.env.GOXLR_PROX_OBS_EXE || '',
  ].join('|');
}

function scanSystem() {
  const key = scanKey();
  if (!process.env.GOXLR_PROX_SYSTEM_FIXTURE && scanCache && scanCacheKey === key && Date.now() - scanCacheAt < 1000) {
    return JSON.parse(JSON.stringify(scanCache));
  }
  const result = scanSystemFresh();
  scanCache = result;
  scanCacheAt = Date.now();
  scanCacheKey = key;
  return JSON.parse(JSON.stringify(result));
}

function scanSystemFresh() {
  const fixture = readFixture();
  if (fixture) {
    const official = fixtureItem(fixture, 'official') || { installed: false, running: false, version: '', path: '' };
    const utility = fixtureItem(fixture, 'utility') || { installed: false, running: false, version: '', path: '', daemonRunning: false };
    const streamdeck = fixtureItem(fixture, 'streamdeck') || { installed: false, running: false, version: '', path: '' };
    const obs = fixtureItem(fixture, 'obs') || { installed: false, running: false, version: '', path: '' };
    return pack([
      describe('official', 'GoXLR driver and official TC-Helicon app', true, official, official.running),
      describe('utility', 'GoXLR Utility', true, utility, utility.running || utility.daemonRunning, utility.installed && !utility.daemonRunning ? 'Daemon not running. Pro X can start it.' : ''),
      describe('streamdeck', 'Elgato Stream Deck app', false, streamdeck, streamdeck.running),
      describe('obs', 'OBS Studio', false, obs, obs.running),
    ]);
  }

  const env = process.env;
  const entries = uninstallEntries();
  const official = officialInstall(entries, env);
  const utility = utilityInstall(entries, env);
  const streamdeck = streamDeckInstall(entries, env);
  const obs = obsInstall(entries, env);
  const names = processNames();
  const officialRunning = processRunning(['GoXLR App.exe'], names);
  const daemonRunning = processRunning(['goxlr-daemon.exe', 'GoXLR-Daemon.exe'], names);
  const utilityUiRunning = processRunning(['GoXLR Utility.exe'], names);
  const streamRunning = processRunning(['StreamDeck.exe'], names);
  const obsRunning = processRunning(['obs64.exe', 'obs32.exe', 'obs.exe'], names);
  return pack([
    describe('official', 'GoXLR driver and official TC-Helicon app', true, official, officialRunning),
    describe('utility', 'GoXLR Utility', true, { ...utility, daemonRunning }, daemonRunning || utilityUiRunning, utility.path && !daemonRunning ? 'Daemon not running. Pro X can start it.' : ''),
    describe('streamdeck', 'Elgato Stream Deck app', false, streamdeck, streamRunning),
    describe('obs', 'OBS Studio', false, obs, obsRunning),
  ]);
}

function pack(items) {
  const byId = Object.fromEntries(items.map((item) => [item.id, item]));
  return {
    checkedAt: Date.now(),
    items,
    byId,
    officialReady: Boolean(byId.official && byId.official.installed),
    utilityReady: Boolean(byId.utility && byId.utility.installed),
    streamDeckAppRunning: Boolean(byId.streamdeck && byId.streamdeck.running),
    obsReady: Boolean(byId.obs && byId.obs.installed),
  };
}

function downloadUrl(id) {
  return DOWNLOADS[id] || '';
}

module.exports = {
  DOWNLOADS,
  scanSystem,
  downloadUrl,
  labelFor,
  parseUninstallDump,
  officialUninstall,
};
