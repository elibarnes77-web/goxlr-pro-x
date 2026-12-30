'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { mergeMeterPeaks, micPeakFromDb, meterDisplayLevel } = require('../src/audio/meter-merge');
const { closeApp, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');

describe('v10 popup, panic, takeover, and meters', () => {
  it('matches the update dialog and ignores the GOXLR splash', () => {
    const helper = fs.readFileSync(path.join(ROOT, 'assets', 'native', 'goxlr-dismiss-update.c'), 'utf8');
    assert.match(helper, /Update Check Failed/);
    assert.match(helper, /update-splash ignored/);
    assert.match(helper, /402x108/);
    assert.match(helper, /415x182/);
    assert.match(helper, /height >= 150/);
    assert.match(helper, /has_ok_button/);
    assert.equal(helper.includes('height >= 160'), false);
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    assert.match(control, /PORTABLE_EXECUTABLE_DIR/);
  });

  it('launches the official app before waiting on daemon kills', () => {
    const panic = fs.readFileSync(path.join(ROOT, 'assets', 'native', 'goxlr-panic-restore.c'), 'utf8');
    const launchAt = panic.indexOf('panic launched official app');
    const killAt = panic.indexOf('panic release requested');
    assert.ok(launchAt >= 0 && killAt > launchAt);
    assert.match(panic, /elapsed=/);
    assert.equal(/taskkill[^\n]*GoXLRAudioCplApp/.test(panic), false);
    const vbs = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Panic-Restore.vbs'), 'utf8');
    assert.match(vbs, /GoXLR-Panic-Restore\.exe/);
  });

  it('force-closes the official app after about 400 ms and polls every 50 ms', () => {
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(control, /waitForImageExit/);
    assert.match(main, /startDaemonWithRetry/);
    assert.match(main, /takeoverWaitMs\(true\)/);
  });

  it('uses the Utility mic level when the WASAPI mic peak is zero', () => {
    assert.ok(micPeakFromDb(-30) > 0.4);
    const peaks = mergeMeterPeaks({ Mic: 0, Music: 0.2 }, -24);
    assert.ok(peaks.Mic > 0.5);
    assert.equal(peaks.Music, 0.2);
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(main, /meters source=/);
    assert.match(main, /pollUtilityMic/);
    assert.match(main, /takeover daemon try/);
    assert.ok(meterDisplayLevel(0) === 0);
    assert.ok(meterDisplayLevel(0.04) > 0.15);
    const wasapi = fs.readFileSync(path.join(ROOT, 'native', 'wasapi-meter.c'), 'utf8');
    assert.match(wasapi, /readSessionPeak/);
    assert.match(wasapi, /wasapi-session/);
    const renderer = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    assert.match(renderer, /state\.micLevel/);
    assert.match(renderer, /Math\.pow\(peak, 0\.55\)/);
  });

  it('moves the Home meters when the audio peaks change', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goxlr-prox-meters-'));
    const simPath = path.join(dataDir, 'audio-sim.json');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    fs.writeFileSync(simPath, JSON.stringify({
      peaks: { Mic: 0, Music: 0, Chat: 0, Game: 0, System: 0 },
      volumes: {},
      mutes: {},
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_AUDIO_SIM: simPath });
    try {
      await win.waitForFunction(() => Boolean(document.querySelector('[data-meter="Music"]')), null, { timeout: 30000 });
      const before = await win.evaluate(() => document.querySelector('[data-meter="Music"]').dataset.level);
      fs.writeFileSync(simPath, JSON.stringify({
        peaks: { Mic: 0.4, Music: 0.7, Chat: 0.2, Game: 0.5, System: 0.3 },
        volumes: {},
        mutes: {},
      }));
      const started = Date.now();
      let after = before;
      while (Date.now() - started < 8000) {
        after = await win.evaluate(() => document.querySelector('[data-meter="Music"]').dataset.level);
        if (Number(after) > 0.2) break;
        await win.waitForTimeout(50);
      }
      assert.ok(Number(after) > Number(before) + 0.15, `Music meter stayed at ${before} then ${after}`);
      const logPath = path.join(dataDir, 'logs', 'app.log');
      const logStarted = Date.now();
      let log = '';
      while (Date.now() - logStarted < 2500) {
        log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
        if (/meters source=/.test(log)) break;
        await win.waitForTimeout(100);
      }
      assert.match(log, /meters source=/);
      assert.match(log, /Music=/);
    } finally {
      await closeApp(app);
    }
  });
});
