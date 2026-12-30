'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

function windowsLogPath(logPath) {
  if (process.platform === 'win32') return logPath;
  return `Z:${logPath.replace(/\//g, '\\')}`;
}

function runHelper(exe, logPath) {
  return new Promise((resolve, reject) => {
    const wine = process.platform === 'win32' ? exe : 'wine';
    const logArg = windowsLogPath(logPath);
    const args = process.platform === 'win32'
      ? ['--log', logArg, '--seconds', '1']
      : [exe, '--log', logArg, '--seconds', '1'];
    const prefix = process.env.WINEPREFIX || path.join(os.homedir(), '.cache', 'wine-goxlr-dismiss-v9');
    fs.mkdirSync(prefix, { recursive: true });
    const child = spawn(wine, args, {
      env: {
        ...process.env,
        WINEDEBUG: '-all',
        WINEPREFIX: prefix,
        DISPLAY: process.env.DISPLAY || ':1',
      },
      stdio: 'ignore',
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('dismiss helper did not exit'));
    }, 180000);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

describe('v9 dismiss helper', () => {
  it('writes its own start line to restore.log', async () => {
    const exe = path.join(ROOT, 'restore', 'GoXLR-Dismiss-Update.exe');
    assert.equal(fs.existsSync(exe), true);
    const dir = tempDir('dismiss-v9');
    const logPath = path.join(dir, 'restore.log');
    const code = await runHelper(exe, logPath);
    assert.equal(code, 0);
    const log = fs.readFileSync(logPath, 'utf8');
    assert.match(log, /update-dismiss helper start/);
    assert.match(log, /update-dismiss helper finished, update popup not closed|update-dismiss helper done/);
  });

  it('spawns the native helper and launches the official app before the helper', () => {
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    const cmd = fs.readFileSync(path.join(ROOT, 'restore', 'GoXLR-Panic-Restore.cmd'), 'utf8');
    assert.match(control, /GoXLR-Dismiss-Update\.exe/);
    assert.match(control, /stdio: 'ignore'/);
    assert.equal(control.includes("spawn('powershell.exe'"), false);
    const launchAt = cmd.indexOf('start "" "%OFFICIAL%"');
    const helperAt = cmd.indexOf('GoXLR-Dismiss-Update.exe');
    assert.ok(launchAt >= 0, 'cmd should still be able to launch the official app');
    assert.ok(helperAt > launchAt, 'dismiss helper should start after the official app');
    assert.equal(cmd.includes('powershell -NoProfile -ExecutionPolicy Bypass -Command'), false);
    assert.equal(/taskkill[^\n]*GoXLRAudioCplApp/.test(cmd), false);
  });
});

describe('v9 takeover timing', () => {
  it('starts the daemon after the official app exits and polls the API every 100 ms', () => {
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    assert.match(main, /takeoverWaitMs\(true\)/);
    assert.match(fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8'), /return cold \? 10000 : 3000/);
    assert.match(main, /takeover close/);
    assert.match(main, /takeover api/);
    assert.match(main, /takeover ready/);
    assert.match(control, /intervalMs = 50/);
    assert.equal(control.includes('await sleep(150);\n  const closed'), false);
  });
});
