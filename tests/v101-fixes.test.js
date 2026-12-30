'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { restoreOfficial } = require('../src/app/restore');
const {
  ensureUtilityDaemon,
  stopUtilityDaemon,
  takeoverWaitMs,
  readMixer,
} = require('../src/app/control');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

function listenUnhealthy(port = 0) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ mixers: {} }));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

describe('v1.0.1 takeover and restore', () => {
  it('waits up to 10 seconds for a cold mixer and keeps the later path shorter', () => {
    const previous = process.env.GOXLR_PROX_TEST;
    delete process.env.GOXLR_PROX_TEST;
    try {
      assert.equal(takeoverWaitMs(true), 10000);
      assert.equal(takeoverWaitMs(false), 3000);
    } finally {
      if (previous == null) delete process.env.GOXLR_PROX_TEST;
      else process.env.GOXLR_PROX_TEST = previous;
    }
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(main, /Taking over/);
    assert.match(main, /recoverFromTakeoverFailure/);
    assert.match(main, /officialRunning/);
    assert.match(main, /holdQuitForRestore\(event, 'quit'\)/);
    assert.match(main, /restoreOfficial/);
    assert.match(main, /ensureUtilityDaemon/);
    assert.equal(main.includes('left Utility running after close'), false);
  });

  it('reuses a healthy daemon and restarts one that is already running without a mixer', async () => {
    const mock = createMockUtility({ serial: 'REUSE-1' });
    const addr = await mock.listen(0);
    const reused = await ensureUtilityDaemon(addr.host, addr.port, { exe: 'missing-daemon', dir: os.tmpdir(), headless: true });
    assert.equal(reused.ok, true);
    assert.equal(reused.reused, true);
    assert.equal(reused.started, false);
    await mock.close();

    const unhealthy = await listenUnhealthy();
    const before = await readMixer('127.0.0.1', unhealthy.port, 200);
    assert.equal(before.mixer, false);
    const pending = await ensureUtilityDaemon('127.0.0.1', unhealthy.port, null);
    assert.equal(pending.ok, true);
    assert.equal(pending.reused, true);
    assert.equal(pending.started, false);
    assert.equal(pending.pending, true);
    await new Promise((resolve) => unhealthy.server.close(resolve));
  });

  it('stops the Utility daemon on restore and confirms the official app launch', async () => {
    const mock = createMockUtility({ serial: 'RESTORE-101' });
    const addr = await mock.listen(0);
    const data = tempDir('restore-101');
    const marker = path.join(data, 'official-started');
    process.env.GOXLR_PROX_DATA = data;
    process.env.GOXLR_PROX_OFFICIAL_MARKER = marker;
    try {
      const result = await restoreOfficial({
        host: addr.host,
        port: addr.port,
        reason: 'hotkey',
        log: () => {},
      });
      assert.equal(mock.state.stopped, true);
      assert.equal(fs.existsSync(marker), true);
      assert.equal(result.officialRunning, true);
      assert.equal(result.ok, true);
      const stopped = await stopUtilityDaemon(addr.host, addr.port);
      assert.equal(stopped.ok, true);
    } finally {
      delete process.env.GOXLR_PROX_OFFICIAL_MARKER;
      await mock.close();
    }
  });

  it('recovers a failed takeover by stopping the daemon and relaunching the official app', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const restore = fs.readFileSync(path.join(ROOT, 'src', 'app', 'restore.js'), 'utf8');
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    const failAt = main.indexOf('async function recoverFromTakeoverFailure');
    const body = main.slice(failAt, failAt + 1200);
    assert.match(body, /stopDaemonStartedByProx\('takeover-failed'\)/);
    assert.match(body, /restoreOfficial/);
    assert.match(body, /officialRunning/);
    assert.match(restore, /relaunchOfficialApp/);
    assert.match(control, /already running without a healthy mixer, waiting/);
    assert.match(main, /already running without a healthy mixer, restarting/);
    assert.match(main, /Never start a second daemon while one is already running/);
    assert.match(main, /takeoverWaitMs\(cold\)/);
    assert.match(control, /takeover daemon reused healthy api/);
    assert.match(control, /taskkill', \['\/IM', DAEMON_IMAGE, '\/F'\]/);
    assert.equal(control.includes("taskkill', ['/IM', 'GoXLRAudioCplApp"), false);
    for (const reason of ['hotkey', 'tray-restore', 'watchdog', 'ui']) {
      assert.equal(main.includes('switchToOfficial') || main.includes(reason), true);
    }
    assert.match(main, /switchToOfficial\('hotkey'\)/);
    assert.match(main, /switchToOfficial\('tray-restore'\)/);
    assert.match(main, /switchToOfficial\(`watchdog:/);
  });
});

describe('v1.0.1 installer and uninstaller', () => {
  it('does not replace an existing desktop shortcut and only removes its own', () => {
    const nsh = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8');
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.equal(pkg.build.nsis.createDesktopShortcut, false);
    assert.match(nsh, /GoXLR Pro X App\.lnk/);
    assert.match(nsh, /GoXLR Pro X 1\.0\.5\.lnk/);
    assert.match(nsh, /Never overwrite or delete a shortcut that points elsewhere|reuse/i);
    assert.match(nsh, /ProxDesktopShortcut/);
    assert.match(nsh, /!include LogicLib\.nsh/);
    assert.match(nsh, /CreateShortcut/);
    assert.match(nsh, /TargetPath/);
    assert.match(nsh, /Delete "\$proxDesktopLink"/);
    assert.equal(nsh.includes('Delete "$DESKTOP\\GoXLR Pro X.lnk"'), false);
    assert.equal(nsh.includes('CreateShortCut "$DESKTOP\\GoXLR Pro X.lnk"'), false);
  });

  it('closes Pro X before uninstall and retries or schedules locked files', () => {
    const nsh = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8');
    assert.match(nsh, /customUnInit/);
    assert.match(nsh, /taskkill \/IM "GoXLR Pro X\.exe"/);
    assert.match(nsh, /taskkill \/F \/IM "GoXLR Pro X\.exe"/);
    assert.match(nsh, /goxlr-daemon\.exe/);
    assert.match(nsh, /GoXLR-Daemon\.exe/);
    assert.match(nsh, /daemonStartedByProx/);
    assert.equal(nsh.includes('GoXLRAudioCplApp'), false);
    assert.equal(/taskkill[^\n]*GoXLR App\.exe/.test(nsh), false);
    assert.match(nsh, /RMDir \/r "\$INSTDIR"/);
    assert.match(nsh, /Delete \/REBOOTOK "\$R0"/);
    assert.match(nsh, /un\.proxScheduleTree/);
    assert.match(nsh, /SetOutPath \$TEMP/);
    assert.match(nsh, /\$proxRebootNeeded == "1"/);
    assert.match(nsh, /app\.asar/);
  });
});
