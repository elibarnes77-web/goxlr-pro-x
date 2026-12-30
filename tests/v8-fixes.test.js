'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { isUpdatePopup, popupClickPoint } = require('../src/app/update-dialog');
const { restoreOfficial } = require('../src/app/restore');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { seedPad, closeApp, waitForBoot, waitForBox, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

async function launch(dataDir) {
  return launchProx(electron, ROOT, dataDir);
}

describe('v8 update popup detection', () => {
  it('treats the small official-app dialog as the update popup', () => {
    const windows = [
      { visible: true, width: 1100, height: 720, title: 'GoXLR', childText: '' },
      { visible: true, width: 400, height: 180, title: '', childText: 'Update Check Failed | Could not verify version with server. Received Status Code: 404 | OK' },
    ];
    assert.equal(isUpdatePopup(windows[1], windows), true);
    assert.equal(isUpdatePopup(windows[0], windows), false);
    const scaled = [
      { visible: true, width: 1650, height: 1080, title: '', childText: '' },
      { visible: true, width: 600, height: 270, title: '', childText: '' },
    ];
    assert.equal(isUpdatePopup(scaled[1], scaled), true);
    assert.equal(isUpdatePopup(scaled[0], scaled), false);
    const point = popupClickPoint({ left: 100, top: 80, width: 400, height: 180 });
    assert.equal(point.x, 300);
    assert.ok(point.y > 180 && point.y < 260);
  });

  it('starts popup dismissal detached and keeps restore under 5 seconds', async () => {
    const restoreSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'restore.js'), 'utf8');
    const cmd = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Panic-Restore.cmd'), 'utf8');
    const vbs = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Panic-Restore.vbs'), 'utf8');
    const helper = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Dismiss-Update.ps1'), 'utf8');
    assert.match(restoreSrc, /spawnUpdateDismissHelper/);
    assert.equal(restoreSrc.includes('watchUpdateCheckFailed'), false);
    assert.match(cmd, /GoXLR-Dismiss-Update\.exe/);
    assert.match(cmd, /GoXLR-Dismiss-Update\.exe/);
    assert.match(vbs, /GoXLR-Panic-Restore\.exe/);
    assert.match(helper, /EnumWindows/);
    assert.match(helper, /EnumChildWindows/);
    assert.match(helper, /AddSeconds\(30\)/);
    assert.match(helper, /update-window hwnd=/);
    assert.match(helper, /update-child hwnd=/);
    assert.match(helper, /update-popup sent Enter/);
    assert.match(helper, /update-popup clicked OK/);
    assert.match(helper, /WM_CLOSE/);
    assert.equal(/taskkill[^\n]*GoXLRAudioCplApp/.test(cmd), false);

    const mock = createMockUtility({ serial: 'RESTORE-V8' });
    const addr = await mock.listen(0);
    const data = tempDir('restore-v8');
    process.env.GOXLR_PROX_DATA = data;
    process.env.GOXLR_PROX_OFFICIAL_MARKER = path.join(data, 'official-started');
    const started = Date.now();
    const result = await restoreOfficial({ host: addr.host, port: addr.port, reason: 'v8', log: () => {} });
    delete process.env.GOXLR_PROX_OFFICIAL_MARKER;
    assert.equal(result.ok, true);
    assert.ok(Date.now() - started < 5000);
    assert.ok(result.elapsedMs < 5000, `restore work took ${result.elapsedMs}ms`);
    await mock.close();
  });
});

describe('v8 sampler lights, retrigger, record hold, and Clear', () => {
  it('turns the pad light off when playback ends and retriggers rapid presses', async () => {
    const dataDir = tempDir('pads-v8');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      sampleFiles: seedPad(dataDir, 'A', 'TopLeft', 'pad-a.wav'),
    }));
    const { app, win } = await launch(dataDir);
    try {
      const pad = win.locator('[data-sample="A:TopLeft"]:visible');
      await pad.waitFor({ state: 'visible', timeout: 15000 });
      const box = await waitForBox(win, '[data-sample="A:TopLeft"]:visible');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      for (let i = 0; i < 5; i += 1) {
        await win.mouse.move(x, y);
        await win.mouse.down();
        await win.mouse.up();
        await win.waitForTimeout(60);
      }
      await win.waitForTimeout(200);
      const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      const lines = log.split('\n').filter((line) => line.includes('playback A:TopLeft') && line.includes('started'));
      assert.equal(lines.length, 5, lines.join(' | '));
      await win.waitForFunction(() => document.querySelectorAll('[data-playing="A:TopLeft"]').length === 0, null, { timeout: 20000 });
      const lit = await win.locator('[data-playing="A:TopLeft"]').count();
      assert.equal(lit, 0, 'pad light should turn off when the sample ends');
    } finally {
      await closeApp(app);
    }
  });

  it('does not record a held pad that already has a sample', async () => {
    const dataDir = tempDir('hold-full');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      sampleFiles: seedPad(dataDir, 'A', 'TopLeft', 'pad-a.wav'),
    }));
    const { app, win } = await launch(dataDir);
    try {
      const box = await waitForBox(win, '[data-sample="A:TopLeft"]:visible');
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await win.mouse.down();
      await win.waitForTimeout(1200);
      await win.mouse.up();
      const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      assert.equal(log.includes('record start A:TopLeft'), false, log);
      assert.match(log, /playback A:TopLeft pad-a\.wav started/);
    } finally {
      await closeApp(app);
    }
  });

  it('records an empty pad only after a 1000 ms hold', async () => {
    const dataDir = tempDir('hold-empty');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      clearedSamples: { 'A:TopRight': true },
    }));
    const { app, win } = await launch(dataDir);
    try {
      await win.locator('[data-sample="A:TopRight"]:visible').waitFor({ state: 'visible', timeout: 15000 });
      const box = await waitForBox(win, '[data-sample="A:TopRight"]:visible');
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const heldAt = Date.now();
      await win.mouse.down();
      await win.waitForTimeout(400);
      let log = fs.existsSync(path.join(dataDir, 'logs', 'app.log'))
        ? fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8')
        : '';
      if (Date.now() - heldAt < 900) assert.equal(log.includes('record start A:TopRight'), false, log);
      while (Date.now() - heldAt < 1300) await win.waitForTimeout(50);
      await win.mouse.up();
      log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      assert.match(log, /record start A:TopRight/);
    } finally {
      await closeApp(app);
    }
  });

  it('turns the Clear light off when Clear is disarmed', async () => {
    const dataDir = tempDir('clear-v8');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launch(dataDir);
    try {
      await win.locator('[data-clear="1"]').click();
      await win.waitForTimeout(150);
      assert.equal(await win.locator('[data-clear-lit="1"]').count(), 1);
      await win.locator('[data-clear="1"]').click();
      await win.waitForTimeout(150);
      assert.equal(await win.locator('[data-clear-lit="1"]').count(), 0);
    } finally {
      await closeApp(app);
    }
  });
});

describe('v8 takeover close timing', () => {
  it('force-closes only the official app and waits for that process to exit', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    assert.match(src, /taskkill', \['\/IM', OFFICIAL_IMAGE, '\/F'\]/);
    assert.match(src, /waitForImageExit/);
    assert.match(src, /taskkill', \['\/IM', OFFICIAL_IMAGE, '\/F'\]/);
    assert.equal(src.includes('GoXLRAudioCplApp.exe\', \'/F'), false);
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(main, /cachedSnapshot\('switching'\)/);
    assert.match(main, /statusFromCache\(settings\.lastUtility, demoStatus\)/);
    assert.match(main, /startDaemonWithRetry/);
    assert.equal(main.includes('snapshotBase(demoStatus, Object.keys(demoStatus.mixers)[0], reason)'), false);
  });
});
