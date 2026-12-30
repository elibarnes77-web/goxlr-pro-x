'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const version = require('../package.json').version;
const unpacked = path.join(root, 'dist', 'win-unpacked');
const elevate = path.join(unpacked, 'resources', 'elevate.exe');
const zip = path.join(root, 'dist', `GoXLR-ProX-${version}-win-x64.zip`);

if (!fs.existsSync(elevate)) {
  throw new Error('resources/elevate.exe is missing from the unpacked app');
}
if (!fs.existsSync(zip)) {
  throw new Error(`${path.basename(zip)} is missing`);
}

execFileSync('zip', ['-u', '-X', zip, 'resources/elevate.exe'], {
  cwd: unpacked,
  stdio: 'inherit',
});

const listing = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' });
if (!listing.split(/\r?\n/).includes('resources/elevate.exe')) {
  throw new Error('zip is missing resources/elevate.exe');
}
