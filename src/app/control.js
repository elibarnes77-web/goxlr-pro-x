'use strict';

const { spawn, execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const { officialAppPath, utilitySearchDirs, OFFICIAL_IMAGE } = require('./discover');
const DAEMON_IMAGE = 'goxlr-daemon.exe';
const UTILITY_UI_IMAGE = 'GoXLR Utility.exe';
const PROTECTED_IMAGES = ['GoXLRAudioCplApp.exe', 'GoXLRAudioCplApp'];

function findDaemon(dirs = utilitySearchDirs()) {
  const preferred = ['goxlr-daemon.exe', 'GoXLR-Daemon.exe'];
  for (const dir of dirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    for (const name of preferred) {
      const file = path.join(dir, name);
      if (fs.existsSync(file)) return { exe: file, dir, headless: true };
    }
    let entries = [];
    try { entries = fs.readdirSync(dir); } catch (err) { entries = []; }
    const daemon = entries.find((name) => /daemon\.exe$/i.test(name));
    if (daemon) return { exe: path.join(dir, daemon), dir, headless: true };
  }
  for (const dir of dirs) {
    const launcher = path.join(dir, UTILITY_UI_IMAGE);
    if (fs.existsSync(launcher)) return { exe: launcher, dir, headless: false };
  }
  return null;
}

function isProtectedImage(name) {
  const base = path.basename(String(name || '')).toLowerCase();
  return PROTECTED_IMAGES.some((item) => item.toLowerCase() === base);
}

function run(command, args, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    let child = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    // execFile's timeout does not always fire under a stuck Windows process check.
    // Restore has to finish even if tasklist or taskkill never returns.
    const timer = setTimeout(() => {
      try { if (child) child.kill(); } catch (err) { /* process already gone */ }
      finish({ ok: false, code: 'TIMEOUT', stdout: '', stderr: `${command} timed out` });
    }, timeoutMs);
    try {
      child = execFile(command, args, { windowsHide: true, timeout: timeoutMs }, (err, stdout, stderr) => {
        finish({
          ok: !err,
          code: err && err.code,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
        });
      });
    } catch (err) {
      finish({ ok: false, code: err.code, stdout: '', stderr: err.message });
    }
  });
}

async function imageRunning(image, timeoutMs = 400) {
  if (process.platform !== 'win32') return false;
  const result = await run('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/NH'], timeoutMs);
  return result.stdout.toLowerCase().includes(image.toLowerCase());
}

async function closeImageGracefully(image, waitMs = 6000) {
  if (isProtectedImage(image)) {
    return { ok: false, error: `Refusing to close protected process ${image}` };
  }
  if (process.platform !== 'win32') return { ok: true, skipped: true };
  if (!(await imageRunning(image))) return { ok: true, alreadyClosed: true };
  // No /F: taskkill posts WM_CLOSE so the app can exit cleanly.
  await run('taskkill', ['/IM', image]);
  const started = Date.now();
  while (Date.now() - started < waitMs) {
    if (!(await imageRunning(image))) return { ok: true, closed: true };
    await sleep(200);
  }
  return { ok: false, error: `${image} did not close` };
}

function waitExitExe() {
  const beside = [];
  if (process.env.PORTABLE_EXECUTABLE_DIR) beside.push(process.env.PORTABLE_EXECUTABLE_DIR);
  if (process.env.PORTABLE_EXECUTABLE_FILE) beside.push(path.dirname(process.env.PORTABLE_EXECUTABLE_FILE));
  const candidates = [
    ...beside.map((dir) => path.join(dir, 'GoXLR-Wait-Exit.exe')),
    path.join(path.dirname(process.execPath), 'GoXLR-Wait-Exit.exe'),
    path.join(__dirname, '..', '..', 'restore', 'GoXLR-Wait-Exit.exe'),
    path.join(__dirname, '..', '..', 'assets', 'native', 'goxlr-wait-exit-v13.exe'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'assets', 'native', 'goxlr-wait-exit-v13.exe'),
  ];
  for (const file of candidates) {
    try {
      if (file && fs.existsSync(file)) return file;
    } catch (err) {
      // Keep looking for the helper beside the portable exe.
    }
  }
  return '';
}

function daemonArgs(found) {
  if (!found || !found.headless) return [];
  return ['--http-bind-address', '127.0.0.1', '--log-level', 'warn'];
}

function waitForImageExit(image, timeoutMs = 2000, spawn = null) {
  if (process.platform !== 'win32') return Promise.resolve({ gone: true, spawned: false });
  const exe = waitExitExe();
  if (!exe) {
    return (async () => {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        if (!(await imageRunning(image))) return { gone: true, spawned: false };
        await sleep(10);
      }
      return { gone: !(await imageRunning(image)), spawned: false };
    })();
  }
  const args = ['--image', image, '--timeout', String(timeoutMs)];
  if (spawn && spawn.exe) {
    args.push('--spawn', spawn.exe, '--cwd', spawn.dir || '');
  }
  return new Promise((resolve) => {
    execFile(exe, args, { windowsHide: true, timeout: timeoutMs + 400 }, (err, stdout) => {
      const text = String(stdout || '');
      resolve({ gone: !err, spawned: /spawned\s+\d+/.test(text), stdout: text });
    });
  });
}

async function imageAlive(image) {
  if (process.platform !== 'win32') return false;
  const exe = waitExitExe();
  if (!exe) return imageRunning(image);
  const result = await run(exe, ['--image', image, '--timeout', '0'], 400);
  if (result.ok) return false;
  if (result.code === 1 || result.code === '1') return true;
  return imageRunning(image);
}

async function daemonIsRunning() {
  if (process.platform !== 'win32') return false;
  if (await imageAlive(DAEMON_IMAGE)) return true;
  if (await imageAlive('GoXLR-Daemon.exe')) return true;
  // The wait helper can miss a live daemon. A longer tasklist check avoids
  // starting a second copy, which exits with "already running".
  if (await imageRunning(DAEMON_IMAGE, 1500)) return true;
  return imageRunning('GoXLR-Daemon.exe', 1500);
}

function takeoverWaitMs(cold) {
  if (process.env.GOXLR_PROX_TEST === '1') return 400;
  // A cold daemon can take several seconds before the mixer appears.
  // A daemon that is already serving the mixer stays on the fast path.
  return cold ? 10000 : 3000;
}

async function closeOfficialAppForTakeover(log = () => {}, daemon = null, options = {}) {
  if (process.platform !== 'win32') return { ok: true, skipped: true };
  if (!(await imageAlive(OFFICIAL_IMAGE))) return { ok: true, alreadyClosed: true };
  // Graceful close never works on this PC. Force only GoXLR App.exe, then wait for exit.
  // The wait helper is armed first so the daemon starts on the process-exit signal.
  // Do not spawn a second daemon when one is already running.
  log('official app force-closing GoXLR App.exe');
  const allowSpawn = options.spawn !== false;
  const spawn = allowSpawn && daemon && daemon.headless ? daemon : null;
  const waiting = waitForImageExit(OFFICIAL_IMAGE, 2000, spawn);
  await run('taskkill', ['/IM', OFFICIAL_IMAGE, '/F'], 800);
  const waited = await waiting;
  const gone = Boolean(waited && waited.gone);
  log(gone ? 'official app force-closed for takeover' : 'official app close failed');
  if (!gone) return { ok: false, error: 'GoXLR App.exe did not close', forced: true };
  return { ok: true, closed: true, forced: true, spawned: Boolean(waited.spawned) };
}

function dismissHelperExe() {
  const beside = [];
  if (process.env.PORTABLE_EXECUTABLE_DIR) beside.push(process.env.PORTABLE_EXECUTABLE_DIR);
  if (process.env.PORTABLE_EXECUTABLE_FILE) beside.push(path.dirname(process.env.PORTABLE_EXECUTABLE_FILE));
  const candidates = [
    ...beside.map((dir) => path.join(dir, 'GoXLR-Dismiss-Update.exe')),
    path.join(path.dirname(process.execPath), 'GoXLR-Dismiss-Update.exe'),
    path.join(__dirname, '..', '..', 'restore', 'GoXLR-Dismiss-Update.exe'),
    path.join(__dirname, '..', '..', 'assets', 'native', 'goxlr-dismiss-update-v11.exe'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'assets', 'native', 'goxlr-dismiss-update-v11.exe'),
  ];
  for (const file of candidates) {
    try {
      if (file && fs.existsSync(file)) return file;
    } catch (err) {
      // Keep looking. The packaged copy sits beside the exe.
    }
  }
  return '';
}

function spawnUpdateDismissHelper(log = () => {}) {
  if (process.platform !== 'win32') return { ok: true, skipped: true };
  const exe = dismissHelperExe();
  if (!exe) {
    log('update-dismiss helper missing');
    return { ok: false, error: 'Update dismiss helper was not found.' };
  }
  const { dataDir } = require('./store');
  const logPath = path.join(dataDir(), 'logs', 'restore.log');
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
  } catch (err) {
    log(`update-dismiss helper log folder failed ${err.message}`);
  }
  // A native helper, not PowerShell. Electron's PowerShell child starts and then
  // stalls before the script runs, so restore.log never gets the helper lines.
  const child = spawn(exe, ['--log', logPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', (err) => log(`update-dismiss helper failed ${err.message}`));
  child.unref();
  log(`update-dismiss helper started ${exe}`);
  return { ok: true, pid: child.pid, exe };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function portOpen(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const req = http.get({ host, port, path: '/api/get-devices', timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function portAccepts(host, port, timeoutMs = 40) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
  });
}

function readMixer(host, port, timeoutMs = 250) {
  return new Promise((resolve) => {
    const req = http.get({ host, port, path: '/api/get-devices', timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        let mixer = false;
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          mixer = Boolean(body && body.mixers && Object.keys(body.mixers).length);
        } catch (err) {
          mixer = false;
        }
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 500, mixer });
      });
    });
    req.on('error', () => resolve({ ok: false, mixer: false }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, mixer: false });
    });
  });
}

async function waitForPort(host, port, timeoutMs, intervalMs = 50) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await portOpen(host, port, 80)) return true;
    await sleep(intervalMs);
  }
  return false;
}

async function waitForPortClosed(host, port, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (!(await portOpen(host, port))) return true;
    await sleep(100);
  }
  return !(await portOpen(host, port));
}

function startDaemon(found) {
  if (!found || !found.exe) return { ok: false, error: 'GoXLR Utility daemon was not found.' };
  if (process.env.GOXLR_PROX_TEST === '1' && !process.env.GOXLR_PROX_ALLOW_SPAWN) {
    return { ok: true, skipped: true };
  }
  const args = daemonArgs(found);
  try {
    const child = spawn(found.exe, args, {
      cwd: found.dir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', () => {});
    child.unref();
    return { ok: true, pid: child.pid, exe: found.exe, headless: found.headless };
  } catch (err) {
    return { ok: false, error: err.message || 'GoXLR Utility did not start.' };
  }
}

function launchOfficialApp() {
  const exe = officialAppPath();
  if (process.env.GOXLR_PROX_OFFICIAL_MARKER) {
    fs.writeFileSync(process.env.GOXLR_PROX_OFFICIAL_MARKER, `${Date.now()}\n`);
    return { ok: true, marker: process.env.GOXLR_PROX_OFFICIAL_MARKER, exe };
  }
  if (process.platform !== 'win32' && !process.env.GOXLR_PROX_OFFICIAL_EXE) {
    return { ok: true, skipped: true, exe };
  }
  if (!exe || !fs.existsSync(exe)) return { ok: false, error: 'The official GoXLR App was not found.' };
  try {
    const child = spawn(exe, [], {
      cwd: path.dirname(exe),
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.on('error', () => {});
    child.unref();
    return { ok: true, pid: child.pid, exe };
  } catch (err) {
    return { ok: false, error: err.message || 'The official GoXLR App did not start.' };
  }
}

function postStopDaemon(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ Daemon: 'StopDaemon' });
    const req = http.request({
      host,
      port,
      path: '/api/command',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: timeoutMs,
    }, (res) => {
      res.resume();
      resolve({ ok: res.statusCode >= 200 && res.statusCode < 300 });
    });
    req.on('error', () => resolve({ ok: false }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false });
    });
    req.write(body);
    req.end();
  });
}

async function waitForDaemonExit(timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (!(await daemonIsRunning())) return true;
    await sleep(80);
  }
  return !(await daemonIsRunning());
}

async function stopUtilityDaemon(host, port) {
  const steps = [];
  if (await portOpen(host, port, 300)) {
    steps.push({ step: 'StopDaemon', ...(await postStopDaemon(host, port, 800)) });
    await waitForPortClosed(host, port, 1200);
  }
  if (process.platform === 'win32') {
    // StopDaemon can close the port and still leave the process alive.
    // A leftover daemon makes the next takeover fail its preflight check.
    if (await daemonIsRunning()) {
      steps.push({ step: 'close-daemon', ...(await run('taskkill', ['/IM', DAEMON_IMAGE], 800)) });
      await run('taskkill', ['/IM', 'GoXLR-Daemon.exe'], 800);
      await waitForDaemonExit(800);
    }
    if (await daemonIsRunning()) {
      steps.push({ step: 'end-daemon', ...(await run('taskkill', ['/IM', DAEMON_IMAGE, '/F'], 800)) });
      await run('taskkill', ['/IM', 'GoXLR-Daemon.exe', '/F'], 800);
      await waitForDaemonExit(800);
    }
  }
  const portClosed = !(await portOpen(host, port, 300));
  const processGone = process.platform !== 'win32' || !(await daemonIsRunning());
  return { ok: portClosed && processGone, steps };
}

async function ensureUtilityDaemon(host, port, found, log = () => {}) {
  const mixer = await readMixer(host, port, 180);
  if (mixer.mixer) {
    log('takeover daemon reused healthy api');
    return { ok: true, reused: true, started: false, pending: false };
  }
  const running = await daemonIsRunning();
  const listening = await portAccepts(host, port, 80);
  if (running || listening) {
    // Do not start a second daemon. A cold daemon gets the long wait, and an
    // unhealthy leftover is restarted only after that wait fails.
    log('takeover daemon already running without a healthy mixer, waiting');
    return { ok: true, reused: true, started: false, pending: true };
  }
  if (!found) return { ok: false, error: 'GoXLR Utility daemon was not found.', reused: false, started: false, pending: false };
  const started = startDaemon(found);
  if (!started.ok) return { ...started, reused: false, started: false, pending: false };
  return { ...started, reused: false, started: !started.skipped, pending: false };
}

async function officialAppIsRunning() {
  if (process.env.GOXLR_PROX_OFFICIAL_MARKER) {
    return fs.existsSync(process.env.GOXLR_PROX_OFFICIAL_MARKER);
  }
  if (process.platform !== 'win32') return true;
  return imageRunning(OFFICIAL_IMAGE);
}

async function relaunchOfficialApp(log = () => {}) {
  let launched = launchOfficialApp();
  const started = Date.now();
  while (Date.now() - started < 2500) {
    if (await officialAppIsRunning()) {
      log('official app running');
      return { ok: true, launched, running: true };
    }
    await sleep(100);
  }
  launched = launchOfficialApp();
  const retryAt = Date.now();
  while (Date.now() - retryAt < 2500) {
    if (await officialAppIsRunning()) {
      log('official app running after retry');
      return { ok: true, launched, running: true };
    }
    await sleep(100);
  }
  log('official app did not start');
  return { ok: false, launched, running: false, error: 'The official GoXLR App did not start.' };
}

module.exports = {
  OFFICIAL_IMAGE,
  DAEMON_IMAGE,
  UTILITY_UI_IMAGE,
  PROTECTED_IMAGES,
  officialAppPath,
  utilitySearchDirs,
  findDaemon,
  isProtectedImage,
  imageRunning,
  closeImageGracefully,
  closeOfficialAppForTakeover,
  waitForImageExit,
  imageAlive,
  daemonIsRunning,
  takeoverWaitMs,
  ensureUtilityDaemon,
  officialAppIsRunning,
  relaunchOfficialApp,
  spawnUpdateDismissHelper,
  dismissHelperExe,
  portOpen,
  portAccepts,
  readMixer,
  daemonArgs,
  waitForPort,
  waitForPortClosed,
  startDaemon,
  launchOfficialApp,
  postStopDaemon,
  stopUtilityDaemon,
  sleep,
};
