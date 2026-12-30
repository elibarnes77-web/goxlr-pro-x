'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

describe('v1.0.2 review fixes', () => {
  it('pins the current supported Electron release', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const installed = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'package.json'), 'utf8'));
    assert.equal(pkg.version, '1.0.5');
    assert.equal(pkg.devDependencies.electron, '45.8.3');
    assert.equal(installed.version, '45.8.3');
  });

  it('denies new windows, blocks in-app navigation, and opens only http(s) targets', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(main, /setWindowOpenHandler/);
    assert.match(main, /action: 'deny'/);
    assert.match(main, /will-navigate/);
    assert.match(main, /web-contents-created/);
    const openAt = main.indexOf("ipcMain.handle('prox:open-target'");
    const body = main.slice(openAt, openAt + 500);
    assert.match(body, /httpUrl/);
    assert.match(body, /Only http and https links can be opened/);
    assert.equal(body.includes('openPath'), false);
    assert.match(main, /parsed\.protocol === 'http:' \|\| parsed\.protocol === 'https:'/);
  });

  it('falls back to Web Audio when a pad does not start', () => {
    const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    assert.match(app, /Sample playback did not start/);
    assert.match(app, /playWithWebAudio/);
    assert.match(app, /enumerateDevices/);
  });

  it('handles WASAPI stdin errors before writing volume or mute', () => {
    const wasapi = fs.readFileSync(path.join(ROOT, 'src', 'audio', 'wasapi.js'), 'utf8');
    assert.match(wasapi, /this\.child\.stdin\.on\('error'/);
    assert.match(wasapi, /wasapi stdin error/);
    const volumeAt = wasapi.indexOf('setVolume(channel, scalar)');
    const muteAt = wasapi.indexOf('setMute(channel, muted)');
    assert.match(wasapi.slice(volumeAt, muteAt), /stdin\.write/);
    assert.match(wasapi.slice(volumeAt, muteAt), /catch \(err\)/);
    assert.match(wasapi.slice(muteAt, muteAt + 700), /catch \(err\)/);
    assert.equal(wasapi.includes('goxlr-wasapi-v6.exe'), false);
    assert.equal(wasapi.includes('goxlr-wasapi-v10.exe'), false);
  });

  it('kills the Utility daemon on uninstall only when Pro X started it', () => {
    const nsh = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8');
    const unInit = nsh.slice(nsh.indexOf('!macro customUnInit'), nsh.indexOf('!macro customUnInstall'));
    assert.match(nsh, /daemonStartedByProx/);
    assert.match(nsh, /settings\.json/);
    assert.match(unInit, /daemonStartedByProx/);
    const flagAt = unInit.indexOf('un.proxDaemonStartedByProx');
    const killAt = unInit.indexOf('taskkill /IM "goxlr-daemon.exe"');
    assert.ok(flagAt >= 0 && killAt > flagAt);
    assert.match(unInit, /\$0 == "1"/);
    assert.equal(unInit.includes('GoXLR App.exe'), false);
    assert.equal(unInit.includes('GoXLRAudioCplApp'), false);
  });

  it('reuses a desktop shortcut that already points at this app', () => {
    const nsh = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8');
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    assert.match(nsh, /proxReuseShortcut/);
    assert.match(nsh, /proxShortcutPointsAtApp/);
    assert.match(nsh, /already points at this app/);
    assert.match(nsh, /Never overwrite or delete a shortcut that points elsewhere/);
    assert.match(readme, /reuses that shortcut/);
    assert.match(readme, /points somewhere else/);
    assert.equal(readme.includes('An existing shortcut with that name is left unchanged'), false);
  });

  it('leaves old helper exes out of the package and adds elevate.exe to the zip', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const files = pkg.build.files.join('\n');
    for (const name of [
      'goxlr-wasapi-v5.exe',
      'goxlr-wasapi-v6.exe',
      'goxlr-wasapi-v10.exe',
      'goxlr-dismiss-update-v9.exe',
      'goxlr-dismiss-update-v10.exe',
      'goxlr-wait-exit-v12.exe',
    ]) {
      assert.match(files, new RegExp(`!assets/native/${name.replace('.', '\\.')}`));
    }
    assert.match(pkg.scripts['build:win'], /include-elevate\.js/);
    const script = fs.readFileSync(path.join(ROOT, 'scripts', 'include-elevate.js'), 'utf8');
    assert.match(script, /resources\/elevate\.exe/);
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    assert.equal(control.includes('goxlr-wait-exit-v12.exe'), false);
    assert.equal(control.includes('goxlr-dismiss-update-v10.exe'), false);
  });
});
