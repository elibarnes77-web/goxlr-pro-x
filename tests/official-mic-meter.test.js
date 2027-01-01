'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { closeApp, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

function writeCommand(request) {
  if (!request || typeof request !== 'object' || !request.Command) return null;
  const command = request.Command[1];
  return typeof command === 'string' ? command : Object.keys(command || {})[0];
}

describe('official-app mic meter uses GoXLR Utility', () => {
  it('polls the daemon mic level in every backend and keeps noteUtilitySeen', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(main, /async function readDaemonMicLevel/);
    assert.match(main, /noteUtilitySeen\(\)/);
    assert.match(main, /daemonMicRetryAt = Date\.now\(\) \+ 2000/);
    assert.equal(main.includes("if (backend !== 'utility' || micPollBusy) return;"), false);
    assert.equal(main.includes("if (backend === 'utility') {\n    try {\n      const found = firstMixer(utilityStatus"), false);
    const pollAt = main.indexOf('const pollUtilityMic');
    const poll = main.slice(pollAt, pollAt + 280);
    assert.match(poll, /readDaemonMicLevel\(\)/);
    const ipcAt = main.indexOf("ipcMain.handle('prox:mic-level'");
    const ipc = main.slice(ipcAt, ipcAt + 700);
    assert.match(ipc, /readDaemonMicLevel\(\)/);
    assert.match(ipc, /source: 'utility'/);
  });

  it('shows the hardware mic level in official-readonly mode when Chat Mic is silent', async () => {
    const mock = createMockUtility({ deviceType: 'Full', serial: 'MIC-OFFICIAL', micLevel: -18.5 });
    const addr = await mock.listen(0);
    const dataDir = tempDir('official-mic');
    const simPath = path.join(dataDir, 'audio-sim.json');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'official',
      takeoverConfirmed: true,
    }));
    fs.writeFileSync(simPath, JSON.stringify({
      peaks: { Mic: 0, Music: 0.2, Chat: 0, Game: 0, System: 0 },
      volumes: {},
      mutes: {},
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_AUDIO_SIM: simPath });
    try {
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.controlMode, 'official');
      assert.equal(snap.backend, 'official-readonly');
      assert.equal(snap.readOnly, true);

      const started = Date.now();
      let mic = null;
      while (Date.now() - started < 8000) {
        mic = await win.evaluate(async () => window.prox.micLevel());
        if (mic && mic.source === 'utility' && Number(mic.level) > -30) break;
        await win.waitForTimeout(50);
      }
      assert.equal(mic.source, 'utility');
      assert.ok(Math.abs(Number(mic.level) + 18.5) < 0.01, `mic level stayed ${mic && mic.level}`);

      await win.waitForFunction(() => Boolean(document.querySelector('[data-meter="Mic"]')), null, { timeout: 30000 });
      const meterStarted = Date.now();
      let level = 0;
      while (Date.now() - meterStarted < 8000) {
        level = Number(await win.evaluate(() => document.querySelector('[data-meter="Mic"]').dataset.level));
        if (level > 0.2) break;
        await win.waitForTimeout(50);
      }
      assert.ok(level > 0.2, `Mic meter stayed at ${level} in official mode`);

      const blocked = await win.evaluate(async () => {
        const current = await window.prox.bootstrap();
        return window.prox.command({
          serial: current.serial,
          command: { SetVolume: ['Mic', 200] },
          demo: false,
        });
      });
      assert.equal(blocked.ok, false);
      assert.equal(blocked.readOnly, true);

      const writes = mock.state.commands.map(writeCommand).filter(Boolean);
      assert.deepEqual(writes, []);
      assert.equal(mock.state.commands.some((request) => request && request.GetMicLevel === 'MIC-OFFICIAL'), true);
    } finally {
      await closeApp(app);
      await mock.close();
    }
  });

  it('falls back to the WASAPI mic peak when the daemon is unavailable', async () => {
    const dataDir = tempDir('official-mic-fallback');
    const simPath = path.join(dataDir, 'audio-sim.json');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'official',
      takeoverConfirmed: true,
    }));
    fs.writeFileSync(simPath, JSON.stringify({
      peaks: { Mic: 0.5, Music: 0, Chat: 0, Game: 0, System: 0 },
      volumes: {},
      mutes: {},
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_AUDIO_SIM: simPath });
    try {
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.backend, 'official-readonly');
      const started = Date.now();
      let mic = null;
      while (Date.now() - started < 8000) {
        mic = await win.evaluate(async () => window.prox.micLevel());
        if (mic && mic.source !== 'utility' && Number(mic.level) > -40) break;
        await win.waitForTimeout(50);
      }
      assert.notEqual(mic.source, 'utility');
      assert.ok(Number(mic.level) > -40, `WASAPI fallback stayed at ${mic && mic.level}`);
    } finally {
      await closeApp(app);
    }
  });
});
