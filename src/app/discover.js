'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const OFFICIAL_IMAGE = 'GoXLR App.exe';
const UTILITY_DIR_NAME = 'GoXLR Utility';

function existing(file) {
  try {
    return Boolean(file) && fs.existsSync(file);
  } catch (err) {
    return false;
  }
}

function regQuery(key, valueName) {
  if (process.platform !== 'win32') return '';
  try {
    const out = execFileSync('reg', ['query', key, '/v', valueName], {
      timeout: 800,
      windowsHide: true,
      encoding: 'utf8',
    });
    const line = String(out).split(/\r?\n/).find((row) => row.includes('REG_'));
    if (!line) return '';
    const match = line.match(/REG_\w+\s+(.+)$/);
    return match ? match[1].trim() : '';
  } catch (err) {
    return '';
  }
}

function programRoots() {
  return [
    process.env['ProgramFiles(x86)'],
    process.env.ProgramFiles,
    process.env.ProgramW6432,
  ].filter(Boolean);
}

function officialCandidates() {
  const found = [];
  if (process.env.GOXLR_PROX_OFFICIAL_EXE) found.push(process.env.GOXLR_PROX_OFFICIAL_EXE);
  const appPath = regQuery('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\GoXLR App.exe', '');
  if (appPath) found.push(appPath.replace(/^"|"$/g, ''));
  const uninstall = regQuery('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR', 'InstallLocation')
    || regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR', 'InstallLocation');
  if (uninstall) found.push(path.join(uninstall.replace(/^"|"$/g, ''), OFFICIAL_IMAGE));
  for (const root of programRoots()) {
    found.push(path.join(root, 'TC-Helicon', 'GOXLR', OFFICIAL_IMAGE));
    found.push(path.join(root, 'TC-Helicon', 'GoXLR', OFFICIAL_IMAGE));
  }
  return [...new Set(found.filter(Boolean))];
}

function officialAppPath() {
  return officialCandidates().find((file) => existing(file)) || '';
}

function utilitySearchDirs() {
  const dirs = [];
  if (process.env.GOXLR_PROX_UTILITY_DIR) dirs.push(process.env.GOXLR_PROX_UTILITY_DIR);
  const local = process.env.LOCALAPPDATA;
  if (local) dirs.push(path.join(local, 'Programs', UTILITY_DIR_NAME));
  const installed = regQuery('HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR Utility', 'InstallLocation')
    || regQuery('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR Utility', 'InstallLocation');
  if (installed) dirs.push(installed.replace(/^"|"$/g, ''));
  for (const root of programRoots()) dirs.push(path.join(root, UTILITY_DIR_NAME));
  return [...new Set(dirs.filter(Boolean))];
}

module.exports = {
  OFFICIAL_IMAGE,
  officialAppPath,
  officialCandidates,
  utilitySearchDirs,
  regQuery,
};
