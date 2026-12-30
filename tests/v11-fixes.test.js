'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

describe('v11 takeover, panic release, and meters', () => {
  it('starts the daemon only after the official app has exited', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    const closeAt = main.indexOf('await closeOfficialAppForTakeover');
    const startAt = main.indexOf('await startDaemonWithRetry');
    assert.ok(closeAt >= 0 && startAt > closeAt);
    assert.equal(main.includes('Start the daemon in parallel'), false);
    assert.equal(main.includes('waitForPort(host, port, 15000, 50)'), false);
    assert.match(main, /starts < 3/);
    assert.match(main, /Back to official app/);
    assert.match(main, /takeover-failed/);
    assert.match(control, /waitForImageExit\(OFFICIAL_IMAGE, 2000, spawn\)/);
    assert.match(control, /--spawn/);
    assert.match(control, /GoXLR App\.exe/);
    assert.equal(control.includes("taskkill', ['/IM', 'GoXLRAudioCplApp"), false);
  });

  it('asks Pro X to close without a forced kill and clears the crash marker', () => {
    const panic = fs.readFileSync(path.join(ROOT, 'assets', 'native', 'goxlr-panic-restore.c'), 'utf8');
    const cmd = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Panic-Restore.cmd'), 'utf8');
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    assert.match(panic, /panic-release/);
    assert.match(panic, /taskkill\.exe \/IM \\"GoXLR Pro X\.exe\\"/);
    assert.equal(/taskkill[^\n]*GoXLR Pro X\.exe[^\n]*\/F/.test(panic), false);
    assert.equal(/taskkill[^\n]*GoXLRAudioCplApp/.test(panic), false);
    assert.match(cmd, /panic-release/);
    assert.equal(/taskkill[^\n]*GoXLR Pro X\.exe[^\n]*\/F/.test(cmd), false);
    assert.match(main, /consumePanicRelease/);
    assert.match(main, /leftInControl: false/);
    const renderer = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    assert.match(renderer, /Back to official app/);
  });

  it('keeps live meters on the Utility backend and logs the source', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const wasapi = fs.readFileSync(path.join(ROOT, 'src', 'audio', 'wasapi.js'), 'utf8');
    assert.match(main, /pollUtilityMic/);
    assert.match(main, /meters source=/);
    assert.match(main, /backend=\$\{backend\}/);
    assert.match(wasapi, /goxlr-wasapi-v11\.exe/);
    assert.match(wasapi, /wasapi helper exited/);
    assert.equal(main.includes("if (backend !== 'utility') return;\n    pollUtilityMic"), false);
  });
});
