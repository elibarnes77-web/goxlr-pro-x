'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { closeApp, seedPad, waitForBoot, waitForBox, launchProx } = require('./helpers');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

async function launch(dataDir, extra = {}) {
  return launchProx(
    electron,
    ROOT,
    dataDir,
    { GOXLR_PROX_OFFICIAL_PORT: extra.officialPort || '0', ...(extra.env || {}) },
    [...(extra.args || []), '.'],
  );
}

async function fitReport(app, win) {
  await app.evaluate(async ({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    const started = Date.now();
    while (!window.isVisible() && Date.now() - started < 10000) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    window.setContentSize(1440, 810);
  });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize());
    if (size[0] > 1460 || size[1] > 830) {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].setContentSize(1440, 810);
      });
    }
    const fitted = await win.evaluate(() => {
      const stage = document.getElementById('stage');
      const client = String(stage && stage.dataset.client || '').split('x').map(Number);
      return client[0] > 0 && client[0] <= 1460 && client[1] <= 830 && Number(stage.dataset.scale) < 0.95;
    });
    if (fitted) break;
    await win.waitForTimeout(200);
  }
  const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentSize());
  const report = await win.evaluate(() => {
    const stageEl = document.getElementById('stage');
    const stage = stageEl.getBoundingClientRect();
    const close = document.querySelector('[data-win="close"]').getBoundingClientRect();
    const meter = document.querySelector('[data-meter="System"]').getBoundingClientRect();
    const deck = document.querySelector('[data-deck="4"]').getBoundingClientRect();
    const client = String(stageEl.dataset.client || '').split('x').map(Number);
    return {
      inner: { w: client[0] || window.innerWidth, h: client[1] || window.innerHeight },
      dpr: window.devicePixelRatio,
      scale: stageEl.dataset.scale,
      client: stageEl.dataset.client,
      stageRight: stage.right,
      stageBottom: stage.bottom,
      closeRight: close.right,
      meterRight: meter.right,
      deckRight: deck.right,
    };
  });
  if (!(size[0] <= 1460 && size[1] <= 830 && report.inner.w <= 1460 && Number(report.scale) < 0.95)) {
    throw new Error(`skin did not fit 1440x810: main ${size.join('x')} page ${JSON.stringify(report)}`);
  }
  return report;
}

function assertFits(report, label) {
  assert.ok(Number(report.scale) < 0.95, `${label} scale should shrink, got ${report.scale}`);
  assert.ok(report.stageRight <= report.inner.w + 1, `${label} stage right ${report.stageRight} > ${report.inner.w}`);
  assert.ok(report.stageBottom <= report.inner.h + 1, `${label} stage bottom ${report.stageBottom} > ${report.inner.h}`);
  assert.ok(report.closeRight <= report.inner.w + 1, `${label} close button clipped`);
  assert.ok(report.meterRight <= report.inner.w + 1, `${label} System meter clipped`);
  assert.ok(report.deckRight <= report.inner.w + 1, `${label} Stream Deck clipped`);
}

describe('v5 window scale, pads, and backends', () => {
  it('scales the skin to a 1440x810 client at 100%, 125%, and 150%', async () => {
    for (const factor of [null, '1.25', '1.5']) {
      const dataDir = tempDir(`scale-${factor || '1'}`);
      fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
        host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      }));
      const { app, win } = await launch(dataDir, {
        args: factor ? [`--force-device-scale-factor=${factor}`] : [],
      });
      try {
        const report = await fitReport(app, win);
        if (factor) assert.ok(Math.abs(report.dpr - Number(factor)) < 0.05, `dpr ${report.dpr}`);
        assertFits(report, factor || '100%');
      } finally {
        await closeApp(app);
      }
    }
  });

  it('lights a pad on pointerdown and logs one playback line', async () => {
    const dataDir = tempDir('pad');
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
      assert.ok(box, 'pad hit area should be visible');
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await win.mouse.down();
      await win.waitForTimeout(40);
      const lit = await win.locator('[data-playing="A:TopLeft"]').count();
      assert.equal(lit, 1, 'pad should light on pointerdown');
      await win.mouse.up();
      await win.waitForTimeout(500);
      const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      const lines = log.split('\n').filter((line) => line.includes('playback A:TopLeft'));
      assert.equal(lines.length, 1, `expected one playback line, got ${lines.length}: ${lines.join(' | ')}`);
    } finally {
      await closeApp(app);
    }
  });

  it('follows a Utility hardware fader patch within 100 ms', async () => {
    const mock = createMockUtility({ deviceType: 'Full', serial: 'PATCH-UI' });
    const addr = await mock.listen(0);
    const dataDir = tempDir('patch');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: addr.port, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    let app;
    let win;
    try {
      ({ app, win } = await launch(dataDir));
      const before = await win.locator('[data-cap="Mic"]').evaluate((el) => el.getBoundingClientRect().top);
      mock.hardwareVolume('Mic', 40);
      await win.waitForTimeout(100);
      const after = await win.evaluate(async () => {
        const snap = await window.prox.refresh();
        return {
          volume: snap.status.mixers[snap.serial].levels.volumes.Mic,
          top: document.querySelector('[data-cap="Mic"]').getBoundingClientRect().top,
          backend: document.getElementById('status-pill').dataset.backend,
        };
      });
      assert.equal(after.backend, 'Pro X control');
      assert.equal(after.volume, 40);
      assert.ok(after.top > before + 8, `cap should move down, before ${before} after ${after.top}`);
    } finally {
      await closeApp(app);
      await mock.close();
    }
  });

  it('shows Official App and loads a profile through the official link', async () => {
    const dataDir = tempDir('official');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launch(dataDir, { officialPort: '16805' });
    const ws = new WebSocket('ws://127.0.0.1:16805/?GOXLRApp');
    try {
      await new Promise((resolve, reject) => {
        ws.on('open', resolve);
        ws.on('error', reject);
      });
      const seen = [];
      ws.on('message', (raw) => seen.push(JSON.parse(String(raw))));
      ws.send(JSON.stringify({
        action: 'com.tchelicon.goxlr.profilechange',
        event: 'sendToPropertyInspector',
        payload: { Profiles: ['Broadcast', 'Night Shift'] },
      }));
      await win.waitForTimeout(1200);
      const pill = await win.locator('#status-pill').getAttribute('data-backend');
      assert.equal(pill, 'Official App');
      await win.evaluate(async () => {
        const snap = await window.prox.bootstrap();
        await window.prox.command({ serial: snap.serial, command: { LoadProfile: ['Night Shift', false] }, demo: false });
      });
      await win.waitForTimeout(200);
      assert.ok(seen.some((msg) => msg.payload && msg.payload.settings && msg.payload.settings.SelectedProfile === 'Night Shift'));
    } finally {
      ws.close();
      await closeApp(app);
    }
  });

  it('rotates a knob and fills its arc', async () => {
    const dataDir = tempDir('knob');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launch(dataDir);
    try {
      await win.locator('[data-knob="reverb"]').waitFor({ state: 'visible', timeout: 15000 });
      const box = await waitForBox(win, '[data-knob="reverb"]');
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await win.mouse.down();
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 40, { steps: 8 });
      const turned = await win.locator('[data-knob-sprite="reverb"]').evaluate((el) => el.style.transform);
      await win.mouse.up();
      assert.match(turned, /rotate\(/);
      const dash = await win.locator('[data-knob-arc="reverb"] .knob-arc-fill').evaluate((el) => el.style.strokeDasharray);
      assert.ok(dash && dash.length > 0, 'arc fill should be set');
    } finally {
      await closeApp(app);
    }
  });
});
