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

async function waitForRestore(mock, marker, dataDir) {
  const started = Date.now();
  while (Date.now() - started < 10000) {
    const stopped = mock.state.stopped === true;
    const launched = fs.existsSync(marker);
    if (stopped && launched) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(mock.state.stopped, true, 'daemon stop was not called');
  assert.equal(fs.existsSync(marker), true, 'official app launch was not called');
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'settings.json'), 'utf8'));
  assert.equal(saved.controlMode, 'official');
  assert.equal(saved.leftInControl, false);
  const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
  assert.match(log, /restore start/);
  assert.match(log, /restore done/);
  assert.equal(/uncaught[\s\S]*Tray is destroyed/.test(log), false);
}

async function launchInControl(name, serial) {
  const mock = createMockUtility({ deviceType: 'Full', serial });
  const addr = await mock.listen(0);
  const dataDir = tempDir(name);
  const marker = path.join(dataDir, 'official-started');
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    host: '127.0.0.1',
    port: addr.port,
    bannerDismissed: true,
    setupSeen: true,
    controlMode: 'prox',
    takeoverConfirmed: true,
  }));
  const launched = await launchProx(electron, ROOT, dataDir, {
    GOXLR_PROX_OFFICIAL_MARKER: marker,
  });
  await launched.win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
  const destroyed = await launched.app.evaluate(() => global.__proxDestroyTray());
  assert.equal(destroyed, true, 'test tray was not destroyed');
  return { mock, dataDir, marker, ...launched };
}

describe('v1.0.5 exit restore with a destroyed tray', () => {
  it('guards tray updates and holds close and quit until restore finishes', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(main, /function trayAlive/);
    assert.match(main, /tray\.isDestroyed\(\)/);
    assert.match(main, /tray refresh failed/);
    assert.match(main, /event\.preventDefault\(\)/);
    assert.match(main, /runExitRestore\('close'\)/);
    assert.match(main, /holdQuitForRestore\(event, 'quit'\)/);
    assert.match(main, /holdQuitForRestore\(event, 'will-quit'\)/);
    assert.match(main, /exit restore fallback/);
    assert.match(main, /SIGINT/);
    assert.match(main, /SIGTERM/);
    const closeAt = main.indexOf("win.on('close'");
    const destroyAt = main.indexOf('function destroyTray');
    const allClosedAt = main.indexOf("app.on('window-all-closed'");
    assert.ok(closeAt > 0 && destroyAt > 0 && allClosedAt > closeAt);
    const allClosed = main.slice(allClosedAt, allClosedAt + 900);
    assert.match(allClosed, /runExitRestore\('close'\)\.finally\(finishClose\)/);
    assert.match(allClosed, /const finishClose = \(\) => \{\s*destroyTray\(\);/);
  });

  it('restores the official app when the window closes while the tray is destroyed', async () => {
    const session = await launchInControl('v105-close', 'EXIT-105');
    try {
      await session.win.locator('[data-win="close"]').click();
      await waitForRestore(session.mock, session.marker, session.dataDir);
    } finally {
      await closeApp(session.app);
      await session.mock.close();
    }
  });

  it('restores the official app when the app quits while the tray is destroyed', async () => {
    const session = await launchInControl('v105-quit', 'QUIT-105');
    try {
      await session.app.evaluate(({ app }) => { app.quit(); });
      await waitForRestore(session.mock, session.marker, session.dataDir);
    } finally {
      await closeApp(session.app);
      await session.mock.close();
    }
  });
});
