'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { DEFAULT_SETTINGS } = require('../src/app/store');
const { closeApp, waitForBox, launchProx } = require('./helpers');
const {
  genderRange,
  genderReadback,
  genderWriteForDisplay,
  applyGenderAmount,
  nextGenderWrite,
} = require('../renderer/knob-wheel');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

function mediumState(amount, rawEncoder) {
  return { style: 'Medium', amount, raw_encoder: rawEncoder };
}

describe('v1.0.4 Gender Utility mapping', () => {
  it('uses the Utility style range instead of a fixed -12..12 knob', () => {
    assert.deepEqual(genderRange('Narrow'), { min: -12, max: 12, home: 0, style: 'Narrow' });
    assert.deepEqual(genderRange('Medium'), { min: -25, max: 25, home: 0, style: 'Medium' });
    assert.deepEqual(genderRange('Wide'), { min: -50, max: 50, home: 0, style: 'Wide' });
    assert.equal(genderReadback('Medium', 1), 0);
    assert.equal(genderReadback('Medium', 12), 11);
    assert.equal(genderReadback('Medium', -12), -13);
    assert.equal(genderReadback('Medium', 25), 25);
  });

  it('raises Medium Gender on wheel up from the hardware values that used to stick', () => {
    const starts = [
      mediumState(-13, -12),
      mediumState(0, 0),
      mediumState(3, 3),
      mediumState(9, 9),
      mediumState(11, 11),
    ];
    for (const start of starts) {
      const write = nextGenderWrite(start, 1);
      const next = applyGenderAmount({ ...start }, write);
      assert.ok(next.amount > start.amount, `wheel up from ${start.amount} stayed at ${next.amount} after writing ${write}`);
      const downWrite = nextGenderWrite(next, -1);
      const down = applyGenderAmount({ ...next }, downWrite);
      assert.ok(down.amount < next.amount, `wheel down from ${next.amount} stayed at ${down.amount}`);
    }
  });

  it('writes a Medium amount that reaches the true maximum', () => {
    const write = genderWriteForDisplay('Medium', 25);
    const next = applyGenderAmount({ style: 'Medium', amount: 11, raw_encoder: 11 }, write);
    assert.equal(next.amount, 25);
    assert.equal(next.raw_encoder, 24);
    const narrow = applyGenderAmount({ style: 'Narrow', amount: 0, raw_encoder: 0 }, genderWriteForDisplay('Narrow', 12));
    assert.equal(narrow.amount, 12);
    const wide = applyGenderAmount({ style: 'Wide', amount: 0, raw_encoder: 0 }, genderWriteForDisplay('Wide', 50));
    assert.equal(wide.amount, 50);
  });
});

describe('v1.0.4 Gender wheel and drag in the window', () => {
  let mock;
  let app;
  let win;
  let dataDir;

  before(async () => {
    mock = createMockUtility({
      deviceType: 'Full',
      serial: 'GENDER-104',
      genderStyle: 'Medium',
      quantizeGender: true,
    });
    const addr = await mock.listen(0);
    dataDir = tempDir('v104-gender');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    ({ app, win } = await launchProx(electron, ROOT, dataDir));
    await win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
  });

  after(async () => {
    if (app) await closeApp(app);
    if (mock) await mock.close();
  });

  function gender() {
    return mock.state.status.mixers['GENDER-104'].effects.current.gender;
  }

  async function showGender(amount, rawEncoder) {
    const current = gender();
    current.style = 'Medium';
    current.amount = amount;
    current.raw_encoder = rawEncoder;
    mock.broadcastStatus();
    await win.waitForTimeout(200);
  }

  async function wheelGender(deltaY) {
    const box = await waitForBox(win, '[data-knob="gender"]');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await win.mouse.wheel(0, deltaY);
    await win.waitForTimeout(250);
  }

  it('raises Medium Gender when the wheel goes up, including from -13, 0, 3, 9, and 11', async () => {
    const starts = [
      [-13, -12],
      [0, 0],
      [3, 3],
      [9, 9],
      [11, 11],
    ];
    for (const [amount, encoder] of starts) {
      await showGender(amount, encoder);
      await wheelGender(-120);
      assert.ok(gender().amount > amount, `wheel up from ${amount} stayed at ${gender().amount}`);
      const raised = gender().amount;
      await wheelGender(120);
      assert.ok(gender().amount < raised, `wheel down from ${raised} stayed at ${gender().amount}`);
    }
  });

  it('lets a Gender drag reach the Medium maximum', async () => {
    await showGender(0, 0);
    const box = await waitForBox(win, '[data-knob="gender"]');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x, y - 220, { steps: 12 });
    await win.mouse.up();
    await win.waitForTimeout(300);
    assert.equal(gender().amount, 25);
  });
});

describe('v1.0.4 exit restore and launch mode', () => {
  it('defaults Take control when Pro X starts to off and restores on exit', () => {
    assert.equal(DEFAULT_SETTINGS.takeControlOnStart, false);
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    assert.match(main, /takeControlOnStart/);
    assert.match(main, /launch official mode/);
    assert.match(main, /Taking control in 3 seconds/);
    assert.match(main, /holdQuitForRestore\(event, 'quit'\)/);
    assert.match(main, /switchToOfficial\(reason\)/);
    assert.match(main, /query-session-end/);
    assert.match(main, /session-end/);
    assert.match(main, /powerMonitor\.on\('shutdown'/);
    assert.equal(main.includes("takeover('launch')") && main.includes('settings.controlMode === \'official\' || !settings.takeoverConfirmed'), false);
    assert.match(app, /Take control when Pro X starts/);
    assert.match(app, /cancel-launch-takeover/);
  });

  it('starts in official mode even when the saved mode was Pro X control', async () => {
    const dataDir = tempDir('v104-launch');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      takeControlOnStart: false,
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_TEST: '0' });
    try {
      await win.waitForTimeout(800);
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.controlMode, 'official');
      assert.equal(snap.readOnly, true);
      const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      assert.match(log, /launch official mode/);
      assert.equal(log.includes('takeover ready launch'), false);
    } finally {
      await closeApp(app);
    }
  });

  it('shows a cancelable 3-second notice before an opted-in launch takeover', async () => {
    const dataDir = tempDir('v104-cancel');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      takeControlOnStart: true,
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_TEST: '0' });
    try {
      await win.waitForFunction(() => {
        const notice = document.getElementById('notice');
        const cancel = document.getElementById('cancel-launch-takeover');
        return notice && cancel && /Taking control in 3 seconds/.test(notice.textContent || '');
      }, null, { timeout: 15000 });
      await win.locator('#cancel-launch-takeover').click();
      await win.waitForTimeout(400);
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.controlMode, 'official');
      const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      assert.equal(log.includes('takeover ready launch'), false);
    } finally {
      await closeApp(app);
    }
  });

  it('relaunches the official app when the window closes while Pro X holds control', async () => {
    const mock = createMockUtility({ deviceType: 'Full', serial: 'EXIT-104' });
    const addr = await mock.listen(0);
    const dataDir = tempDir('v104-exit');
    const marker = path.join(dataDir, 'official-started');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, {
      GOXLR_PROX_OFFICIAL_MARKER: marker,
    });
    try {
      await win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
      await win.locator('[data-win="close"]').click();
      const started = Date.now();
      while (!fs.existsSync(marker) && Date.now() - started < 8000) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(fs.existsSync(marker), true);
      const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
      assert.equal(saved.controlMode, 'official');
      assert.equal(saved.leftInControl, false);
    } finally {
      await closeApp(app);
      await mock.close();
    }
  });

  it('relaunches the official app when tray Quit is used while Pro X holds control', async () => {
    const mock = createMockUtility({ deviceType: 'Full', serial: 'TRAY-104' });
    const addr = await mock.listen(0);
    const dataDir = tempDir('v104-tray');
    const marker = path.join(dataDir, 'official-started');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, {
      GOXLR_PROX_OFFICIAL_MARKER: marker,
    });
    try {
      await win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
      await win.evaluate(async () => window.prox.trayActivate('quit'));
      const started = Date.now();
      while (!fs.existsSync(marker) && Date.now() - started < 8000) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(fs.existsSync(marker), true);
    } finally {
      await closeApp(app);
      await mock.close();
    }
  });
});
