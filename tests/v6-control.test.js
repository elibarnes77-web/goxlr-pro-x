'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { _electron: electron } = require('playwright');
const { createVolumeHold } = require('../src/goxlr/volume-hold');
const { channelForName, preferMic } = require('../src/audio/endpoint-match');
const { createStateLog } = require('../src/app/state-log');
const { findDaemon, isProtectedImage, PROTECTED_IMAGES, stopUtilityDaemon } = require('../src/app/control');
const { restoreOfficial } = require('../src/app/restore');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { closeApp, launchProx, waitForBox } = require('./helpers');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

describe('v6 volume hold', () => {
  it('maps 0-255 and keeps a commanded value across a nearby settle echo', () => {
    let now = 1000;
    const hold = createVolumeHold({ now: () => now });
    assert.equal(hold.command('System', 126), 126);
    assert.equal(hold.command('Mic', 300), 255);
    const status = {
      mixers: {
        A: { levels: { volumes: { System: 128, Mic: 255 } } },
      },
    };
    status.mixers.A.levels.volumes.System = 40;
    hold.apply(status);
    assert.equal(status.mixers.A.levels.volumes.System, 126, 'one stale read must not drop the hold');
    status.mixers.A.levels.volumes.System = 128;
    hold.apply(status);
    assert.equal(status.mixers.A.levels.volumes.System, 126);
    now = 3000;
    status.mixers.A.levels.volumes.System = 200;
    hold.apply(status);
    assert.equal(status.mixers.A.levels.volumes.System, 200);
  });

  it('keeps the commanded value when a probe still reports the previous fader', () => {
    let now = 5000;
    const hold = createVolumeHold({ now: () => now, graceMs: 1500 });
    hold.command('System', 126);
    const stale = { mixers: { A: { levels: { volumes: { System: 40 } } } } };
    hold.apply(stale);
    hold.apply(stale);
    assert.equal(stale.mixers.A.levels.volumes.System, 126);
    const echoed = { mixers: { A: { levels: { volumes: { System: 128 } } } } };
    hold.apply(echoed);
    assert.equal(echoed.mixers.A.levels.volumes.System, 126);
    now = 7000;
    const moved = { mixers: { A: { levels: { volumes: { System: 200 } } } } };
    hold.apply(moved);
    assert.equal(moved.mixers.A.levels.volumes.System, 200);
  });
});

describe('v6 endpoint match', () => {
  it('maps Chat Mic, Broadcast capture, and the named render endpoints', () => {
    assert.equal(channelForName('Chat Mic (TC-Helicon GoXLR)', true), 'Mic');
    assert.equal(channelForName('Broadcast Stream Mix (TC-Helicon GoXLR)', true), 'Mic');
    assert.equal(channelForName('System (TC-HELICON GoXLR)', false), 'System');
    assert.equal(channelForName('Game (TC-Helicon GoXLR)', false), 'Game');
    assert.equal(channelForName('Chat (TC-Helicon GoXLR)', false), 'Chat');
    assert.equal(channelForName('Music (TC-Helicon GoXLR)', false), 'Music');
    assert.equal(channelForName('Sample (TC-Helicon GoXLR)', false), 'Sample');
    assert.equal(channelForName('Speakers (Realtek)', false), null);
    assert.equal(preferMic('Microphone (TC-Helicon GoXLR)', 'Chat Mic (TC-Helicon GoXLR)'), true);
  });
});

describe('v6 probe log', () => {
  it('logs once per state change', () => {
    const lines = [];
    const note = createStateLog((line) => lines.push(line));
    note('utility-missing:refused', 'utility probe failed ECONNREFUSED');
    note('utility-missing:refused', 'utility probe failed ECONNREFUSED');
    note('utility-missing:refused', 'utility probe failed ECONNREFUSED');
    note('utility', 'backend Utility');
    assert.deepEqual(lines, ['utility probe failed ECONNREFUSED', 'backend Utility']);
  });
});

describe('v6 daemon discovery and protected processes', () => {
  it('finds goxlr-daemon.exe and never treats the audio panel as a stop target', () => {
    const dir = tempDir('utility');
    fs.writeFileSync(path.join(dir, 'goxlr-daemon.exe'), '');
    fs.writeFileSync(path.join(dir, 'GoXLR Utility.exe'), '');
    const found = findDaemon([dir]);
    assert.equal(found.headless, true);
    assert.equal(path.basename(found.exe), 'goxlr-daemon.exe');
    assert.equal(isProtectedImage('GoXLRAudioCplApp.exe'), true);
    assert.equal(isProtectedImage('goxlr-daemon.exe'), false);
    assert.ok(PROTECTED_IMAGES.includes('GoXLRAudioCplApp.exe'));
    const restoreSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'restore.js'), 'utf8');
    const controlSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    const cmd = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Panic-Restore.cmd'), 'utf8');
    for (const text of [restoreSrc, controlSrc, cmd]) {
      assert.equal(text.includes('taskkill /IM GoXLRAudioCplApp'), false);
      assert.equal(/taskkill[^\n]*GoXLRAudioCplApp/.test(text), false);
    }
  });
});

describe('v6 restore timing', () => {
  it('stops a Utility mock and finishes under 5 seconds', async () => {
    const mock = createMockUtility({ serial: 'RESTORE-1' });
    const addr = await mock.listen(0);
    const data = tempDir('restore');
    const marker = path.join(data, 'official-started');
    process.env.GOXLR_PROX_DATA = data;
    process.env.GOXLR_PROX_OFFICIAL_MARKER = marker;
    const started = Date.now();
    const result = await restoreOfficial({
      host: addr.host,
      port: addr.port,
      reason: 'test',
      log: () => {},
    });
    const elapsed = Date.now() - started;
    delete process.env.GOXLR_PROX_OFFICIAL_MARKER;
    assert.equal(result.ok, true);
    assert.ok(result.elapsedMs < 5000, `restore took ${result.elapsedMs}ms`);
    assert.ok(elapsed < 5000, `wall clock ${elapsed}ms`);
    assert.equal(fs.existsSync(marker), true);
    assert.equal(mock.state.stopped, true);
    await mock.close();
  });

  it('does not call a process check after the Utility port is already closed', async () => {
    const mock = createMockUtility({ serial: 'RESTORE-PORT' });
    const addr = await mock.listen(0);
    const started = Date.now();
    const stopped = await stopUtilityDaemon(addr.host, addr.port);
    const elapsed = Date.now() - started;
    assert.equal(stopped.ok, true);
    assert.equal(mock.state.stopped, true);
    assert.ok(elapsed < 2000, `stop took ${elapsed}ms`);
    assert.equal(stopped.steps.some((step) => step.step === 'close-daemon'), false);
    await mock.close();
  });
});

describe('v6 cli restore', () => {
  it('runs --restore without opening the mixer window', async () => {
    const mock = createMockUtility({ serial: 'RESTORE-CLI' });
    const addr = await mock.listen(0);
    const data = tempDir('cli-restore');
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
    }));
    const marker = path.join(data, 'official-started');
    const electronBin = require('electron');
    const started = Date.now();
    const code = await new Promise((resolve, reject) => {
      const child = spawn(electronBin, ['.', '--restore'], {
        cwd: ROOT,
        env: {
          ...process.env,
          GOXLR_PROX_DATA: data,
          GOXLR_PROX_OFFICIAL_MARKER: marker,
          GOXLR_PROX_TEST: '1',
          DISPLAY: process.env.DISPLAY || ':1',
        },
      });
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('restore cli timed out'));
      }, 15000);
      child.on('exit', (exitCode) => {
        clearTimeout(timer);
        resolve(exitCode);
      });
      child.on('error', reject);
    });
    const elapsed = Date.now() - started;
    assert.equal(code, 0);
    assert.ok(elapsed < 12000, `cli restore took ${elapsed}ms`);
    assert.equal(mock.state.stopped, true);
    assert.equal(fs.existsSync(marker), true);
    await mock.close();
  });
});

describe('v6 title bar and probe log', () => {
  it('shows the control toggle and logs a missing Utility once', async () => {
    const dataDir = tempDir('toggle');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir);
    try {
      await waitForBox(win, '#control-toggle', 45000);
      const label = await win.locator('#control-toggle').innerText();
      assert.equal(label, 'Pro X control');
      await win.waitForTimeout(2500);
      const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      const probes = log.split('\n').filter((line) => line.includes('utility probe failed'));
      assert.equal(probes.length, 1, log);
      await win.locator('#control-toggle').click();
      await win.waitForTimeout(800);
      const after = await win.locator('#control-toggle').innerText();
      assert.equal(after, 'Official app');
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.readOnly, true);
    } finally {
      await closeApp(app);
    }
  });
});
