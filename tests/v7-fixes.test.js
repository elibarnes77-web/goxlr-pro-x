'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { guardUtilityCommand } = require('../src/goxlr/command-guard');
const { cacheFromStatus, statusFromCache } = require('../src/app/official-cache');
const { createStatus } = require('../src/goxlr/demo-state');
const { seedPad, closeApp, waitForBoot, waitForBox, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

async function launch(dataDir, extraEnv = {}) {
  return launchProx(electron, ROOT, dataDir, extraEnv);
}

function sampleCommands(mock) {
  return mock.state.commands.filter((cmd) => {
    const body = cmd && cmd.Command && cmd.Command[1];
    if (!body || typeof body !== 'object') return false;
    return Object.keys(body).some((name) => /Sample/.test(name));
  });
}

describe('v7 sampler command guard', () => {
  it('rejects PlayNextSample and bad indices when the Utility slot is empty', () => {
    const status = createStatus({ serial: 'EMPTY-1' });
    status.mixers['EMPTY-1'].sampler.banks.A.TopLeft.samples = [];
    const empty = guardUtilityCommand(status, 'EMPTY-1', { PlayNextSample: ['A', 'TopLeft'] });
    assert.equal(empty.ok, false);
    assert.match(empty.error, /no samples/);
    const badBank = guardUtilityCommand(status, 'EMPTY-1', { PlayNextSample: ['Z', 'TopLeft'] });
    assert.equal(badBank.ok, false);
    status.mixers['EMPTY-1'].sampler.banks.A.TopRight.samples = [{ name: 'Laugh' }];
    const badIndex = guardUtilityCommand(status, 'EMPTY-1', { RemoveSampleByIndex: ['A', 'TopRight', 4] });
    assert.equal(badIndex.ok, false);
    const ok = guardUtilityCommand(status, 'EMPTY-1', { PlayNextSample: ['A', 'TopRight'] });
    assert.equal(ok.ok, true);
  });

  it('keeps cached official profile names and drops demo profile names', () => {
    const live = createStatus({ serial: 'REAL-1' });
    live.files.profiles = ['Broadcast', 'Night Shift'];
    live.mixers['REAL-1'].profile_name = 'Night Shift';
    const cache = cacheFromStatus(live);
    const shown = statusFromCache(cache, createStatus({ serial: 'FULL-DEMO-001' }));
    assert.deepEqual(shown.status.files.profiles, ['Broadcast', 'Night Shift']);
    assert.equal(shown.status.files.profiles.includes('Default'), false);
    assert.equal(shown.status.mixers[shown.serial].profile_name, 'Night Shift');
    const empty = statusFromCache(null, createStatus({ serial: 'FULL-DEMO-001' }));
    assert.deepEqual(empty.status.files.profiles, []);
  });
});

describe('v7 empty sampler slot', () => {
  let mock;
  let app;
  let win;
  let dataDir;

  before(async () => {
    mock = createMockUtility({ deviceType: 'Full', serial: 'EMPTY-UI', emptySampler: true });
    const addr = await mock.listen(0);
    dataDir = tempDir('empty-pad');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      sampleFiles: seedPad(dataDir, 'A', 'TopLeft', 'pad-a.wav'),
    }));
    ({ app, win } = await launch(dataDir));
    const live = await win.evaluate(async () => (await window.prox.bootstrap()).live);
    assert.equal(live, true);
  });

  after(async () => {
    if (app) await closeApp(app);
    if (mock) await mock.close();
  });

  it('plays an empty Utility pad locally and never sends PlayNextSample', async () => {
    const pad = win.locator('[data-sample="A:TopLeft"]:visible');
    await pad.waitFor({ state: 'visible', timeout: 15000 });
    const box = await waitForBox(win, '[data-sample="A:TopLeft"]:visible');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await win.mouse.down();
    await win.mouse.up();
    await win.waitForTimeout(600);
    const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
    assert.match(log, /playback A:TopLeft pad-a\.wav started/);
    assert.equal(sampleCommands(mock).length, 0, JSON.stringify(sampleCommands(mock)));
    const blocked = await win.evaluate(async () => {
      const snap = await window.prox.bootstrap();
      return window.prox.command({
        serial: snap.serial,
        command: { PlayNextSample: ['A', 'TopLeft'] },
        demo: false,
      });
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.blocked, true);
    assert.equal(sampleCommands(mock).filter((cmd) => cmd.Command[1].PlayNextSample).length, 0);
    const stillUp = await win.evaluate(async () => (await window.prox.bootstrap()).live);
    assert.equal(stillUp, true);
    assert.equal(mock.state.stopped, undefined);
  });
});

describe('v7 volume write policy', () => {
  let mock;
  let app;
  let win;

  before(async () => {
    mock = createMockUtility({ deviceType: 'Full', serial: 'VOL-UI' });
    mock.state.status.mixers['VOL-UI'].levels.volumes.Chat = 126;
    mock.state.status.mixers['VOL-UI'].levels.volumes.Music = 123;
    const addr = await mock.listen(0);
    const dataDir = tempDir('vol-click');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    ({ app, win } = await launch(dataDir));
  });

  after(async () => {
    if (app) await closeApp(app);
    if (mock) await mock.close();
  });

  it('does not write Chat or Music back to Utility when the fader is only clicked', async () => {
    await win.waitForTimeout(800);
    const before = mock.state.commands.filter((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume).length;
    for (const channel of ['Chat', 'Music']) {
      const box = await waitForBox(win, `[data-volume="${channel}"]`);
      await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await win.waitForTimeout(700);
    const sets = mock.state.commands.filter((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume);
    assert.equal(sets.length, before);
    assert.equal(mock.state.status.mixers['VOL-UI'].levels.volumes.Chat, 126);
    assert.equal(mock.state.status.mixers['VOL-UI'].levels.volumes.Music, 123);
  });
});

describe('v7 official mode screen', () => {
  it('shows Official app in control and the cached Utility profile names', async () => {
    const dataDir = tempDir('official-ui');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: false,
      setupSeen: true,
      controlMode: 'official',
      takeoverConfirmed: true,
      lastUtility: {
        serial: 'REAL-1',
        profiles: ['Broadcast', 'Night Shift', 'Podcast'],
        micProfiles: ['Voice'],
        profileName: 'Night Shift',
        micProfileName: 'Voice',
        volumes: { Chat: 126, Music: 123 },
      },
    }));
    const { app, win } = await launch(dataDir);
    try {
      await win.waitForTimeout(800);
      const view = await win.evaluate(async () => {
        const snap = await window.prox.bootstrap();
        return {
          label: snap.backendLabel,
          readOnly: snap.readOnly,
          profiles: snap.status.files.profiles,
          toast: document.getElementById('toast').textContent,
          toastHidden: document.getElementById('toast').classList.contains('hidden'),
          pill: document.getElementById('status-pill').textContent,
        };
      });
      assert.equal(view.label, 'Official app in control');
      assert.equal(view.pill, 'Official app in control');
      assert.equal(view.readOnly, true);
      assert.deepEqual(view.profiles, ['Broadcast', 'Night Shift', 'Podcast']);
      assert.equal(view.profiles.includes('Default'), false);
      assert.equal(view.toastHidden, true);
      assert.equal(/Demo mode/.test(view.toast), false);
    } finally {
      await closeApp(app);
    }
  });
});

describe('v7 notice clear and restore prompt', () => {
  it('clears the restore notice after switching back to Pro X control', async () => {
    const mock = createMockUtility({ deviceType: 'Full', serial: 'NOTICE-UI' });
    const addr = await mock.listen(0);
    const dataDir = tempDir('notice');
    const marker = path.join(dataDir, 'official-started');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launch(dataDir, { GOXLR_PROX_OFFICIAL_MARKER: marker });
    try {
      await waitForBox(win, '#control-toggle', 45000);
      await win.locator('#control-toggle').click({ timeout: 45000 });
      await win.waitForTimeout(800);
      const officialNotice = await win.locator('#notice').innerText();
      assert.match(officialNotice, /Official app restored/);
      await win.waitForFunction(() => {
        const toggle = document.getElementById('control-toggle');
        return toggle && !toggle.disabled;
      }, null, { timeout: 15000 });
      await win.locator('#control-toggle').click();
      await win.waitForTimeout(1200);
      const notice = await win.locator('#notice').evaluate((el) => ({
        text: el.textContent,
        hidden: el.classList.contains('hidden'),
      }));
      assert.equal(/Official app restored/.test(notice.text), false, notice.text);
      assert.equal(/Utility stopped/.test(notice.text), false, notice.text);
    } finally {
      await closeApp(app);
      await mock.close();
    }
  });

  it('shows the next-launch restore prompt as a centered in-window dialog', async () => {
    const dataDir = tempDir('prompt');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      leftInControl: true,
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, {
      GOXLR_PROX_TEST: '0',
      GOXLR_PROX_OFFICIAL_MARKER: path.join(dataDir, 'official-started'),
    });
    try {
      await win.waitForFunction(() => {
        const ask = document.getElementById('ask');
        return ask && !ask.classList.contains('hidden') && /controlling the GoXLR/.test(document.getElementById('ask-message').textContent || '');
      }, null, { timeout: 20000 });
      const box = await win.evaluate(() => {
        const ask = document.getElementById('ask').getBoundingClientRect();
        const card = document.querySelector('.ask-card').getBoundingClientRect();
        return {
          message: document.getElementById('ask-message').textContent,
          yes: document.getElementById('ask-yes').textContent,
          no: document.getElementById('ask-no').textContent,
          cardCenterX: card.left + card.width / 2,
          cardCenterY: card.top + card.height / 2,
          viewW: window.innerWidth,
          viewH: window.innerHeight,
          visible: ask.width > 0 && ask.height > 0 && card.width > 0,
        };
      });
      assert.match(box.message, /Restore the official GoXLR App|controlling the GoXLR/);
      assert.equal(box.yes, 'Restore official app');
      assert.equal(box.no, 'Keep Pro X control');
      assert.equal(box.visible, true);
      assert.ok(Math.abs(box.cardCenterX - box.viewW / 2) < 40, `prompt x ${box.cardCenterX} view ${box.viewW}`);
      assert.ok(Math.abs(box.cardCenterY - box.viewH / 2) < 80, `prompt y ${box.cardCenterY} view ${box.viewH}`);
      await win.locator('#ask-no').click();
      await win.waitForTimeout(400);
      const hidden = await win.locator('#ask').evaluate((el) => el.classList.contains('hidden'));
      assert.equal(hidden, true);
    } finally {
      await closeApp(app);
    }
  });
});
