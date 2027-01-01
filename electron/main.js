'use strict';

const { app, BrowserWindow, ipcMain, shell, screen, dialog, protocol, Tray, Menu, globalShortcut, nativeImage, powerMonitor } = require('electron');
const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const { GoXLRClient } = require('../src/goxlr/client');
const { createStatus } = require('../src/goxlr/demo-state');
const { UtilityStream } = require('../src/goxlr/utility-stream');
const { OfficialAppLink } = require('../src/goxlr/official-app');
const { OFFICIAL_CANNOT } = require('../src/goxlr/official-limits');
const { WasapiBridge } = require('../src/audio/wasapi');
const { createVolumeHold, clampVolume } = require('../src/goxlr/volume-hold');
const store = require('../src/app/store');
const samples = require('../src/app/samples');
const { logLine } = require('../src/app/log');
const { createStateLog } = require('../src/app/state-log');
const { launchBounds, clampToWorkArea, fitSixteenNine } = require('../src/app/window-bounds');
const { loadDeck, saveDeck } = require('../src/app/streamdeck-store');
const { sendHotkey } = require('../src/app/hotkey');
const { openPhysicalDeck } = require('../src/app/streamdeck-hid');
const {
  findDaemon,
  startDaemon,
  waitForPort,
  portAccepts,
  readMixer,
  imageRunning,
  daemonIsRunning,
  takeoverWaitMs,
  ensureUtilityDaemon,
  stopUtilityDaemon,
  DAEMON_IMAGE,
  sleep,
} = require('../src/app/control');
const { restoreOfficial } = require('../src/app/restore');
const { applyGenderAmount } = require('../renderer/knob-wheel');
const { closeOfficialAppForTakeover } = require('../src/app/control');
const { guardUtilityCommand, clampVolumeByte } = require('../src/goxlr/command-guard');
const { cacheFromStatus, statusFromCache } = require('../src/app/official-cache');
const { mergeMeterPeaks } = require('../src/audio/meter-merge');
const { scanSystem, downloadUrl } = require('../src/app/system-check');

// Keep Chromium from opening a media session for pad playback. On Windows that
// session can surface the runtime's default artwork over the mixer.
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'prox-sample',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

let win;
let settings = store.loadSettings();
let demoStatus = createStatus({ deviceType: settings.demoDevice || 'Full' });
let live = false;
let lastError = '';
let pollTimer = null;
let meterTimer = null;
let utilityMicDb = null;
let micPollBusy = false;
let daemonMicSerial = null;
let daemonMicRetryAt = 0;
let daemonMicInFlight = null;
let cachedDaemon = null;
let takeoverFailed = false;
let launchTakeoverPending = false;
let launchTakeoverCancel = null;
let panicReleaseBusy = false;
let backend = 'demo';
let utilityStream = null;
let utilityStatus = null;
let officialStatus = createStatus({ deviceType: settings.demoDevice || 'Full', serial: 'OFFICIAL-APP' });
let officialLink = null;
let audioBridge = null;
let physicalDeck = null;
const pendingAudio = {};
let dragOffset = null;
let boundsTimer = null;
let clientSizeTimer = null;
let lastClientSize = '';
let intendedBounds = null;
let applyingBounds = false;
let tray = null;
let switching = false;
let controlArmed = false;
let daemonStartedByProx = Boolean(settings.daemonStartedByProx);
let missCount = 0;
let notice = '';
let controlStatus = '';
let readOnly = false;
const volumeHold = createVolumeHold();
const noteProbe = createStateLog(logLine);
const noteBackend = createStateLog(logLine);
const noteStream = createStateLog(logLine);
const testing = process.env.GOXLR_PROX_TEST === '1';
const restoreOnly = process.argv.includes('--restore');
const UTILITY_RELEASES = 'https://github.com/GoXLR-on-Linux/goxlr-utility/releases';
let watchdogTrips = 0;
let watchdogHoldUntil = 0;
let metersPaused = false;
let systemCheck = null;
let systemCheckTimer = null;
let utilityPortLive = false;
let utilitySeenAt = 0;

function noteUtilitySeen() {
  utilitySeenAt = Date.now();
  utilityPortLive = true;
}

function iconPath() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'assets', 'icon', 'icon.ico'),
    path.join(__dirname, '..', 'renderer', 'skin', 'icon.png'),
  ];
  const fs = require('fs');
  return candidates.find((file) => fs.existsSync(file));
}

function client() {
  return new GoXLRClient({ host: settings.host, port: Number(settings.port) || 14564, timeoutMs: 1800 });
}

function firstMixer(status) {
  const serial = Object.keys(status.mixers || {})[0];
  return serial ? { serial, mixer: status.mixers[serial] } : null;
}

function clearDaemonMic(backoff) {
  utilityMicDb = null;
  daemonMicSerial = null;
  if (backoff) daemonMicRetryAt = Date.now() + 2000;
}

async function daemonMicSerialNow() {
  const fromStatus = firstMixer(utilityStatus || {});
  if (fromStatus && fromStatus.serial) return fromStatus.serial;
  if (daemonMicSerial) return daemonMicSerial;
  const found = firstMixer((await client().getDevices()) || {});
  return found ? found.serial : null;
}

// Read-only hardware mic level. Official-app mode still uses this: WASAPI maps
// Mic to Chat Mic, which stays silent when the GoXLR is not routed there.
async function readDaemonMicLevel() {
  if (Date.now() < daemonMicRetryAt) return null;
  if (daemonMicInFlight) return daemonMicInFlight;
  daemonMicInFlight = (async () => {
    try {
      const serial = await daemonMicSerialNow();
      if (!serial) {
        clearDaemonMic(true);
        return null;
      }
      const level = await client().getMicLevel(serial);
      utilityMicDb = level;
      daemonMicSerial = serial;
      daemonMicRetryAt = 0;
      noteUtilitySeen();
      return level;
    } catch (err) {
      clearDaemonMic(true);
      return null;
    } finally {
      daemonMicInFlight = null;
    }
  })();
  return daemonMicInFlight;
}

function backendLabel() {
  if (controlStatus) return controlStatus;
  if (readOnly || (settings.controlMode === 'official' && !testing)) return 'Official app in control';
  if (backend === 'utility') return 'Pro X control';
  if (backend === 'official') return 'Official App';
  if (takeoverFailed) return 'Takeover failed';
  return 'Demo';
}

function rememberUtilityStatus(status) {
  const cached = cacheFromStatus(status);
  if (!cached) return;
  if (JSON.stringify(settings.lastUtility || null) === JSON.stringify(cached)) return;
  settings = store.saveSettings({ ...settings, lastUtility: cached });
}

function officialReadonlySnapshot() {
  const built = statusFromCache(settings.lastUtility, demoStatus);
  return snapshotBase(built.status, built.serial, 'official-readonly');
}

function cachedSnapshot(reason) {
  // Keep the last real Utility names. Demo profile names stay off the switch.
  const built = statusFromCache(settings.lastUtility, demoStatus);
  return snapshotBase(built.status, built.serial, reason);
}

function utilityPort() {
  return Number(settings.port) || 14564;
}

function utilityHost() {
  return settings.host || '127.0.0.1';
}

function audioChannel(channel) {
  if (channel === 'Mic') return 'Mic';
  if (channel === 'Sample') return 'Sample';
  return channel;
}

function applyWasapiVolumes(status) {
  if (!audioBridge || backend !== 'official') return status;
  const snap = audioBridge.snapshot();
  const found = firstMixer(status);
  if (!found) return status;
  const mixer = found.mixer;
  for (const channel of ['Mic', 'Music', 'Chat', 'Game', 'System', 'Sample']) {
    const key = audioChannel(channel);
    const pending = pendingAudio[channel];
    if (pending && Date.now() < pending.until) continue;
    if (snap.volumes && snap.volumes[key] != null) {
      mixer.levels.volumes[channel] = Math.round(snap.volumes[key] * 255);
    }
    if (snap.mutes && snap.mutes[key] != null) {
      const fader = Object.entries(mixer.fader_status).find(([, info]) => info.channel === channel);
      if (fader) fader[1].mute_state = snap.mutes[key] ? 'MutedToAll' : 'Unmuted';
    }
  }
  return status;
}

function officialSnapshotStatus() {
  const status = officialStatus;
  const found = firstMixer(status);
  const link = officialLink ? officialLink.snapshot() : { profiles: [], activeProfile: null, routes: {} };
  if (link.profiles.length) status.files.profiles = link.profiles.slice();
  if (found && link.activeProfile) found.mixer.profile_name = link.activeProfile;
  if (found) {
    for (const [input, outputs] of Object.entries(link.routes || {})) {
      if (!found.mixer.router[input]) continue;
      for (const [output, on] of Object.entries(outputs)) {
        if (found.mixer.router[input][output] != null) found.mixer.router[input][output] = Boolean(on);
      }
    }
  }
  return applyWasapiVolumes(status);
}

function snapshotBase(status, serial, reason) {
  return {
    live,
    reason,
    backend,
    backendLabel: backendLabel(),
    officialLimits: OFFICIAL_CANNOT,
    status,
    serial,
    settings,
    dataDir: store.dataDir(),
    audio: audioBridge ? audioBridge.snapshot() : null,
    controlMode: settings.controlMode || 'official',
    controlStatus,
    readOnly,
    notice,
    takeoverFailed,
    launchTakeoverPending,
    restoreHotkey: settings.restoreHotkey || 'Control+Alt+Shift+G',
    setup: setupGuidance(),
    systemCheck: systemCheck || refreshSystemCheck(),
  };
}

function applyUtilityLive(utilityLive) {
  if (utilityLive === true) utilityPortLive = true;
  else if (utilityLive === false) utilityPortLive = false;
  if (process.env.GOXLR_PROX_SYSTEM_FIXTURE || !utilityPortLive || !systemCheck || !systemCheck.byId || !systemCheck.byId.utility) return systemCheck;
  const utility = systemCheck.byId.utility;
  utility.installed = true;
  utility.running = true;
  utility.daemonRunning = true;
  utility.detail = '';
  utility.status = utility.version ? `Running (${utility.version})` : 'Running';
  systemCheck.utilityReady = true;
  return systemCheck;
}

function refreshSystemCheck(utilityLive) {
  try {
    systemCheck = scanSystem();
  } catch (err) {
    logLine(`system check failed ${err.message}`);
    systemCheck = systemCheck || { items: [], byId: {}, officialReady: false, utilityReady: false };
  }
  applyUtilityLive(utilityLive);
  cachedDaemon = findDaemon();
  return systemCheck;
}

async function utilityPortAnswers() {
  if (process.env.GOXLR_PROX_SYSTEM_FIXTURE) return null;
  try {
    if (await portAccepts(utilityHost(), utilityPort(), 1500)) {
      noteUtilitySeen();
      return true;
    }
    // A busy PC can miss one short connect even while Utility is still answering.
    if (utilitySeenAt && Date.now() - utilitySeenAt < 8000) return true;
    return false;
  } catch (err) {
    return utilitySeenAt && Date.now() - utilitySeenAt < 8000;
  }
}

async function refreshSystemCheckLive(utilityLive) {
  const live = utilityLive == null ? await utilityPortAnswers() : utilityLive;
  return refreshSystemCheck(live == null ? undefined : live);
}

function setupGuidance() {
  const check = systemCheck || refreshSystemCheck();
  const utility = (check.byId && check.byId.utility && check.byId.utility.installed) || cachedDaemon || findDaemon();
  const official = check.byId && check.byId.official && check.byId.official.installed;
  if (!utility) {
    return {
      code: 'utility-missing',
      message: 'Install GoXLR Utility to control the mixer. Pro X stays in official-app mode until you choose otherwise.',
      link: UTILITY_RELEASES,
      linkLabel: 'GoXLR Utility releases',
    };
  }
  if (!official) {
    return {
      code: 'official-missing',
      message: 'The official GoXLR App was not found. Install the official drivers and app if you want one-click restore.',
    };
  }
  if (lastError === 'no-device') {
    return {
      code: 'no-device',
      message: 'No GoXLR or GoXLR Mini is connected. Plug the mixer in over USB.',
    };
  }
  return null;
}

function panicReleasePath() {
  return path.join(store.dataDir(), 'panic-release');
}

function consumePanicRelease() {
  const marker = panicReleasePath();
  if (!fs.existsSync(marker)) return false;
  try { fs.unlinkSync(marker); } catch (err) { /* next launch can clear it */ }
  settings = store.saveSettings({ ...settings, controlMode: 'official', leftInControl: false });
  controlArmed = false;
  readOnly = true;
  live = false;
  backend = 'official-readonly';
  takeoverFailed = false;
  logLine('panic release cleared crash recovery');
  return true;
}

async function releaseAfterPanic() {
  if (panicReleaseBusy || !fs.existsSync(panicReleasePath())) return;
  panicReleaseBusy = true;
  try {
    consumePanicRelease();
    if (utilityStream) {
      utilityStream.close();
      utilityStream = null;
    }
    notice = '';
    if (win && !win.isDestroyed()) win.close();
    else app.quit();
  } finally {
    panicReleaseBusy = false;
  }
}

function markDaemonStarted() {
  daemonStartedByProx = true;
  settings = store.saveSettings({ ...settings, daemonStartedByProx: true });
}

function clearDaemonStarted() {
  daemonStartedByProx = false;
  if (settings.daemonStartedByProx) settings = store.saveSettings({ ...settings, daemonStartedByProx: false });
}

async function stopDaemonStartedByProx(reason) {
  if (!daemonStartedByProx && !settings.daemonStartedByProx) return { ok: true, skipped: true };
  const stopped = await stopUtilityDaemon(utilityHost(), utilityPort());
  logLine(`stopped daemon started by Pro X ${reason} ok=${Boolean(stopped.ok)}`);
  if (stopped.ok) clearDaemonStarted();
  return stopped;
}

async function recoverFromTakeoverFailure(message) {
  takeoverFailed = true;
  controlArmed = false;
  readOnly = true;
  live = false;
  backend = 'takeover-failed';
  logLine(`takeover failed ${message}`);
  // Same recovery as Panic: stop the daemon we started, relaunch the official app, then verify it.
  if (daemonStartedByProx || settings.daemonStartedByProx) {
    await stopDaemonStartedByProx('takeover-failed');
  }
  const restored = await restoreOfficial({
    host: utilityHost(),
    port: utilityPort(),
    reason: 'takeover-failed',
    log: logLine,
  });
  settings = store.saveSettings({ ...settings, controlMode: 'official', leftInControl: false, daemonStartedByProx: false });
  daemonStartedByProx = false;
  const running = Boolean(restored.officialRunning);
  notice = running
    ? `${message} Official app is running.`
    : `${message} The official app did not start. Use GoXLR Panic Restore.`;
  logLine(`takeover fallback officialRunning=${running}`);
  return cachedSnapshot('takeover-failed');
}

function takeoverFailureSnapshot(message) {
  takeoverFailed = true;
  controlArmed = false;
  readOnly = true;
  live = false;
  backend = 'takeover-failed';
  notice = message;
  logLine(`takeover failed ${message}`);
  return cachedSnapshot('takeover-failed');
}

function publishStatus(snap) {
  if (win && !win.isDestroyed()) win.webContents.send('prox:status', snap);
  refreshTray();
}

function trayAlive() {
  try {
    return Boolean(tray && typeof tray.isDestroyed === 'function' && !tray.isDestroyed());
  } catch (err) {
    return false;
  }
}

function destroyTray() {
  if (!tray) return;
  try {
    if (trayAlive()) tray.destroy();
  } catch (err) {
    logLine(`tray destroy failed ${err && err.message ? err.message : err}`);
  }
  tray = null;
}

function setControlStatus(text) {
  controlStatus = text || '';
}

async function confirmTakeover() {
  if (settings.takeoverConfirmed) return true;
  const answer = await askInWindow({
    title: 'GoXLR Pro X',
    message: 'Pro X will take control of the GoXLR.',
    detail: 'This closes only the official GoXLR App. It does not touch the audio driver or GoXLRAudioCplApp. GoXLR Utility starts in the background. Press Ctrl+Alt+Shift+G or the title-bar button to switch back.',
    buttons: ['Take control', 'Use official app'],
    cancelId: 1,
  });
  const take = answer === 0;
  settings = store.saveSettings({
    ...settings,
    takeoverConfirmed: true,
    controlMode: take ? 'prox' : 'official',
  });
  return take;
}

let pendingAsk = null;
let pendingAskSpec = null;
let rendererAskReady = false;

function presentAsk(spec) {
  if (!win || win.isDestroyed() || !spec) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.setAlwaysOnTop(true);
  if (rendererAskReady) win.webContents.send('prox:ask', spec);
}

function askInWindow(spec) {
  return new Promise((resolve) => {
    pendingAsk = resolve;
    pendingAskSpec = spec;
    if (!win || win.isDestroyed()) {
      resolve(spec.cancelId || 1);
      return;
    }
    presentAsk(spec);
  }).finally(() => {
    pendingAskSpec = null;
    if (win && !win.isDestroyed()) win.setAlwaysOnTop(false);
  });
}

async function offerRestoreAfterCrash() {
  if (!settings.leftInControl || testing) return false;
  const answer = await askInWindow({
    title: 'GoXLR Pro X',
    message: 'Pro X closed while it was controlling the GoXLR.',
    detail: 'GoXLR Utility was left running so audio could continue. Restore the official GoXLR App now?',
    buttons: ['Restore official app', 'Keep Pro X control'],
    cancelId: 1,
  });
  return answer === 0;
}

async function waitForMixer(host, port, found, closeStarted, spawnAt, budgetMs, state) {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (state.portMs == null && await portAccepts(host, port, 30)) {
      state.portMs = Date.now() - spawnAt;
      logLine(`takeover port open ${state.portMs}ms`);
    }
    const devices = await readMixer(host, port, state.portMs == null ? 40 : 180);
    if (devices.mixer) {
      const mixerMs = Date.now() - spawnAt;
      logLine(`takeover mixer visible ${mixerMs}ms`);
      logLine(`takeover utility ready starts=${state.starts}`);
      return { ok: true, attempt: state.starts || 1, portMs: state.portMs, mixerMs };
    }
    if (devices.ok && state.portMs == null) {
      state.portMs = Date.now() - spawnAt;
      logLine(`takeover port open ${state.portMs}ms`);
    }
    const running = process.platform === 'win32'
      ? await daemonIsRunning()
      : Boolean(state.sawProcess || state.starts);
    if (running) {
      state.sawProcess = true;
      if (!state.loggedAlive) {
        logLine(`takeover daemon still running start=${Date.now() - closeStarted}ms`);
        state.loggedAlive = true;
      }
    } else if (state.starts < 3 && (state.starts === 0 || state.sawProcess || Date.now() - state.lastStart >= 400)) {
      // Never start a second daemon while one is already running.
      const started = startDaemon(found);
      if (started.ok && !started.skipped) markDaemonStarted();
      state.starts += 1;
      state.sawProcess = false;
      state.loggedAlive = false;
      state.lastStart = Date.now();
      logLine(`takeover daemon try ${state.starts} ${started.exe || ''} headless=${Boolean(found.headless)} start=${Date.now() - closeStarted}ms`);
      if (!started.ok) return started;
    }
    await sleep(15);
  }
  return null;
}

async function startDaemonWithRetry(host, port, found, closeStarted, alreadySpawned, cold = true) {
  const state = {
    starts: alreadySpawned ? 1 : 0,
    sawProcess: Boolean(alreadySpawned),
    lastStart: alreadySpawned ? Date.now() : 0,
    loggedAlive: false,
    portMs: null,
  };
  const spawnAt = Date.now();
  if (alreadySpawned) {
    logLine(`takeover daemon try ${state.starts} ${found.exe || ''} headless=${Boolean(found.headless)} start=${Date.now() - closeStarted}ms spawned-on-exit=1`);
  }
  const first = await waitForMixer(host, port, found, closeStarted, spawnAt, takeoverWaitMs(cold), state);
  if (first) return first;
  const leftover = (await daemonIsRunning()) || (await portAccepts(host, port, 80));
  if (leftover) {
    logLine('takeover daemon already running without a healthy mixer, restarting');
    await stopUtilityDaemon(host, port);
    state.starts = 0;
    state.sawProcess = false;
    state.loggedAlive = false;
    state.lastStart = 0;
    const restarted = await waitForMixer(host, port, found, closeStarted, Date.now(), takeoverWaitMs(true), state);
    if (restarted) return restarted;
  }
  logLine(`takeover daemon api not ready starts=${state.starts}`);
  return { ok: false, error: 'GoXLR Utility did not show the mixer.', attempt: state.starts, portMs: state.portMs };
}

async function takeover(reason) {
  if (switching) return currentSnapshot();
  switching = true;
  readOnly = false;
  notice = '';
  takeoverFailed = false;
  try {
    setControlStatus('Taking over…');
    publishStatus(cachedSnapshot('switching'));
    const host = utilityHost();
    const port = utilityPort();
    const closeStarted = Date.now();
    await refreshSystemCheckLive();
    const found = cachedDaemon || findDaemon();
    cachedDaemon = found;
    const mixerAlready = Boolean((await readMixer(host, port, 80)).mixer);
    const daemonBusy = mixerAlready || await daemonIsRunning() || await portAccepts(host, port, 80);
    const closed = await closeOfficialAppForTakeover(logLine, found, { spawn: !daemonBusy });
    const closeMs = Date.now() - closeStarted;
    const spawnMs = closed.spawned ? closeMs : null;
    logLine(`takeover close ${closeMs}ms forced=${Boolean(closed.forced)}`);
    if (closed.spawned) {
      markDaemonStarted();
      logLine(`takeover spawn ${spawnMs}ms on-exit=1`);
    }
    if (!closed.ok) {
      setControlStatus('');
      return recoverFromTakeoverFailure(closed.error || 'The official GoXLR App did not close. Back to official app.');
    }
    let portMs = 0;
    let mixerMs = 0;
    if (await readMixer(host, port, 40).then((devices) => devices.mixer)) {
      logLine('takeover utility already listening');
      logLine('takeover port open 0ms');
      logLine('takeover mixer visible 0ms');
    } else {
      setControlStatus('Taking over…');
      publishStatus(cachedSnapshot('switching'));
      if (!found) {
        setControlStatus('');
        return recoverFromTakeoverFailure('GoXLR Utility was not found. Back to official app.');
      }
      const apiStarted = Date.now();
      if (!closed.spawned) {
        const prepared = await ensureUtilityDaemon(host, port, found, logLine);
        logLine(`takeover spawn ${Date.now() - closeStarted}ms ${prepared.exe || ''} reused=${Boolean(prepared.reused)}`);
        if (prepared.started) markDaemonStarted();
        if (!prepared.ok) {
          setControlStatus('');
          return recoverFromTakeoverFailure(`${prepared.error || 'GoXLR Utility did not start.'} Back to official app.`);
        }
        if (prepared.reused && (await readMixer(host, port, 180)).mixer) {
          logLine('takeover utility already listening');
          logLine('takeover port open 0ms');
          logLine('takeover mixer visible 0ms');
        } else {
          const cold = !prepared.reused || Boolean(prepared.pending);
          const started = await startDaemonWithRetry(host, port, found, closeStarted, true, cold);
          const apiMs = Date.now() - apiStarted;
          portMs = started.portMs == null ? apiMs : started.portMs;
          mixerMs = started.mixerMs == null ? apiMs : started.mixerMs;
          logLine(`takeover api ${apiMs}ms ready=${Boolean(started.ok)} tries=${started.attempt || 3}`);
          if (!started.ok) {
            setControlStatus('');
            return recoverFromTakeoverFailure(`${started.error || 'GoXLR Utility did not start.'} Back to official app.`);
          }
        }
      } else {
        const started = await startDaemonWithRetry(host, port, found, closeStarted, true, true);
        const apiMs = Date.now() - apiStarted;
        portMs = started.portMs == null ? apiMs : started.portMs;
        mixerMs = started.mixerMs == null ? apiMs : started.mixerMs;
        logLine(`takeover api ${apiMs}ms ready=${Boolean(started.ok)} tries=${started.attempt || 3}`);
        if (!started.ok) {
          setControlStatus('');
          return recoverFromTakeoverFailure(`${started.error || 'GoXLR Utility did not start.'} Back to official app.`);
        }
      }
    }
    settings = store.saveSettings({ ...settings, controlMode: 'prox', leftInControl: true });
    controlArmed = true;
    missCount = 0;
    backend = 'utility';
    takeoverFailed = false;
    setControlStatus('');
    publishStatus(cachedSnapshot('switching'));
    const snap = await probe();
    const total = Date.now() - closeStarted;
    logLine(`takeover phases close=${closeMs}ms spawn=${spawnMs == null ? closeMs : spawnMs}ms port=${portMs}ms mixer=${mixerMs}ms total=${total}ms`);
    logLine(`takeover ready ${reason || 'launch'} close=${closeMs}ms total=${total}ms`);
    return snap;
  } finally {
    switching = false;
    setControlStatus('');
  }
}

async function switchToOfficial(reason) {
  if (switching) return { ok: false, busy: true };
  switching = true;
  controlArmed = false;
  missCount = 0;
  try {
    try {
      setControlStatus('Restoring official app');
      publishStatus(cachedSnapshot('switching'));
    } catch (err) {
      logLine(`restore status failed ${err && err.message ? err.message : err}`);
    }
    if (utilityStream) {
      utilityStream.close();
      utilityStream = null;
    }
    const result = await restoreOfficial({
      host: utilityHost(),
      port: utilityPort(),
      reason: reason || 'switch',
      log: logLine,
    });
    const daemonStopped = Boolean(result.stopped && result.stopped.ok);
    if (daemonStopped) clearDaemonStarted();
    settings = store.saveSettings({
      ...settings,
      controlMode: 'official',
      leftInControl: false,
      daemonStartedByProx: daemonStopped ? false : Boolean(daemonStartedByProx || settings.daemonStartedByProx),
    });
    readOnly = true;
    live = false;
    backend = 'official-readonly';
    takeoverFailed = false;
    volumeHold.clear();
    notice = result.ok
      ? `Official app restored in ${result.elapsedMs} ms.`
      : 'Official app restore did not finish. Use GoXLR Panic Restore if the mixer is stuck.';
    setControlStatus('');
    const snap = officialReadonlySnapshot();
    try {
      publishStatus(snap);
    } catch (err) {
      logLine(`restore status failed ${err && err.message ? err.message : err}`);
    }
    return { ...result, snap };
  } finally {
    switching = false;
    setControlStatus('');
  }
}

async function switchToProx(reason) {
  const allowed = await confirmTakeover();
  if (!allowed) {
    readOnly = true;
    settings = store.saveSettings({ ...settings, controlMode: 'official', leftInControl: false });
    return officialReadonlySnapshot();
  }
  settings = store.saveSettings({ ...settings, controlMode: 'prox' });
  readOnly = false;
  notice = '';
  return takeover(reason || 'toggle');
}

async function watchdogRestore(why) {
  if (switching || !controlArmed || settings.controlMode !== 'prox') return;
  if (Date.now() < watchdogHoldUntil) return;
  watchdogTrips += 1;
  if (watchdogTrips > 3) {
    logLine(`watchdog paused after ${watchdogTrips - 1} restores`);
    notice = 'Utility stopped. Automatic restore is paused. Use the title-bar button or Panic Restore.';
    publishStatus(cachedSnapshot('watchdog-paused'));
    return;
  }
  watchdogHoldUntil = Date.now() + watchdogTrips * 4000;
  logLine(`watchdog restore ${why} trip=${watchdogTrips}`);
  notice = `Utility stopped (${why}). Restoring the official GoXLR App.`;
  await switchToOfficial(`watchdog:${why}`);
  notice = `Utility stopped (${why}). Official app restored.`;
  publishStatus(await probe());
}

async function ensureUtilityStream() {
  if (utilityStream) return;
  const stream = new UtilityStream({
    host: settings.host,
    port: Number(settings.port) || 14564,
    onStatus: (status) => {
      utilityStatus = volumeHold.apply(status);
      if (backend !== 'utility' || !win || win.isDestroyed()) return;
      const found = firstMixer(utilityStatus);
      if (!found) return;
      win.webContents.send('prox:status', snapshotBase(utilityStatus, found.serial, 'connected'));
    },
    onClose: () => {
      utilityStream = null;
      noteStream('utility-ws-closed', 'utility websocket closed');
    },
  });
  try {
    utilityStatus = await stream.connect();
    utilityStream = stream;
    noteStream('utility-ws-open', 'utility websocket connected');
  } catch (err) {
    noteStream(`utility-ws-failed:${err.message}`, `utility websocket failed ${err.message}`);
  }
}

let probeInFlight = null;

async function probe() {
  if (probeInFlight) return probeInFlight;
  probeInFlight = probeFresh().finally(() => {
    probeInFlight = null;
  });
  return probeInFlight;
}

async function probeFresh() {
  try {
    // A scan shells out to the process list. Keep that off the mixer probe so
    // bootstrap stays responsive while the 3s system check runs separately.
    if (!systemCheck) refreshSystemCheck();
    const recentlySeen = utilitySeenAt && Date.now() - utilitySeenAt < 2000;
    if (!recentlySeen) {
      const utilityLive = await utilityPortAnswers();
      if (utilityLive != null) applyUtilityLive(utilityLive);
    } else {
      applyUtilityLive(true);
    }
  } catch (err) {
    if (!systemCheck) refreshSystemCheck(false);
  }
  if (switching) {
    if (backend === 'utility' && utilityStatus) {
      return snapshotBase(utilityStatus, (firstMixer(utilityStatus) || {}).serial, 'switching');
    }
    return cachedSnapshot('switching');
  }
  if (settings.controlMode === 'official') {
    readOnly = true;
    live = false;
    backend = 'official-readonly';
    noteBackend('official-readonly', 'backend Official app in control');
    return officialReadonlySnapshot();
  }
  if (takeoverFailed) {
    readOnly = true;
    live = false;
    backend = 'takeover-failed';
    noteBackend('takeover-failed', 'backend takeover failed');
    return cachedSnapshot('takeover-failed');
  }
  try {
    const status = volumeHold.apply(await client().getDevices());
    const found = firstMixer(status);
    if (found) {
      backend = 'utility';
      live = true;
      readOnly = false;
      lastError = '';
      missCount = 0;
      utilityStatus = status;
      rememberUtilityStatus(status);
      await ensureUtilityStream();
      noteUtilitySeen();
      noteProbe('utility-ok');
      noteBackend('utility', 'backend Utility');
      return snapshotBase(utilityStatus || status, found.serial, 'connected');
    }
    lastError = 'no-device';
    noteBackend('utility-no-device', 'utility connected with no GoXLR');
    if (controlArmed && !testing) {
      missCount += 1;
      if (missCount >= 2) await watchdogRestore('device disconnected');
    }
  } catch (err) {
    lastError = 'utility-missing';
    noteProbe(`utility-missing:${err.message}`, `utility probe failed ${err.message}`);
    if (controlArmed && settings.controlMode === 'prox' && !testing) {
      missCount += 1;
      if (missCount >= 2) await watchdogRestore('daemon unavailable');
    }
  }
  if (utilityStream) {
    utilityStream.close();
    utilityStream = null;
  }
  if (officialLink && officialLink.connected && !readOnly) {
    backend = 'official';
    live = true;
    lastError = '';
    noteBackend('official', 'backend Official App');
    const status = officialSnapshotStatus();
    const found = firstMixer(status);
    return snapshotBase(status, found ? found.serial : null, 'official');
  }
  backend = 'demo';
  live = false;
  noteBackend(`demo:${lastError || 'waiting'}`, `backend Demo ${lastError || 'waiting'}`);
  if (settings.lastUtility && settings.controlMode === 'prox') {
    return cachedSnapshot(lastError || 'utility-missing');
  }
  return snapshotBase(demoStatus, Object.keys(demoStatus.mixers)[0], lastError || 'utility-missing');
}

function applyDemoCommand(serial, command) {
  const mixer = demoStatus.mixers[serial] || demoStatus.mixers[Object.keys(demoStatus.mixers)[0]];
  if (!mixer) return;
  const name = typeof command === 'string' ? command : Object.keys(command)[0];
  const args = typeof command === 'string' ? undefined : command[name];

  switch (name) {
    case 'SetVolume': mixer.levels.volumes[args[0]] = args[1]; break;
    case 'SetFader': mixer.fader_status[args[0]].channel = args[1]; break;
    case 'SetFaderMuteState': mixer.fader_status[args[0]].mute_state = args[1]; break;
    case 'SetCoughMuteState': mixer.cough_button.state = args; break;
    case 'SetRouter': mixer.router[args[0]][args[1]] = Boolean(args[2]); break;
    case 'SetGateActive': mixer.mic_status.noise_gate.enabled = Boolean(args); break;
    case 'SetGateThreshold': mixer.mic_status.noise_gate.threshold = args; break;
    case 'SetCompressorThreshold': mixer.mic_status.compressor.threshold = args; break;
    case 'SetCompressorRatio': mixer.mic_status.compressor.ratio = args; break;
    case 'SetCompressorMakeupGain': mixer.mic_status.compressor.makeup_gain = args; break;
    case 'SetDeeser': mixer.levels.deess = args; break;
    case 'SetEqGain': mixer.mic_status.equaliser.gain[args[0]] = args[1]; break;
    case 'SetEqMiniGain': mixer.mic_status.equaliser_mini.gain[args[0]] = args[1]; break;
    case 'SetMicrophoneGain': mixer.mic_status.mic_gains[args[0]] = args[1]; break;
    case 'LoadProfile': mixer.profile_name = args[0]; break;
    case 'LoadMicProfile': mixer.mic_profile_name = args[0]; break;
    case 'SaveProfile': break;
    case 'SaveProfileAs':
    case 'NewProfile':
      mixer.profile_name = args;
      if (!demoStatus.files.profiles.includes(args)) demoStatus.files.profiles.push(args);
      break;
    case 'SetGlobalColour': mixer.lighting.simple.Global = { colour_one: args }; break;
    case 'SetAnimationMode': mixer.lighting.animation.mode = args; break;
    case 'SetFaderColours':
      mixer.lighting.faders[args[0]].colours = { colour_one: args[1], colour_two: args[2] };
      break;
    default:
      if (!mixer.effects && !mixer.sampler) break;
      if (mixer.effects) {
        if (name === 'SetActiveEffectPreset') mixer.effects.active_preset = args;
        if (name === 'SetReverbAmount') mixer.effects.current.reverb.amount = args;
        if (name === 'SetPitchAmount') mixer.effects.current.pitch.amount = args;
        if (name === 'SetEchoAmount') mixer.effects.current.echo.amount = args;
        if (name === 'SetGenderAmount') applyGenderAmount(mixer.effects.current.gender, args);
        if (name === 'SetMegaphoneEnabled') mixer.effects.current.megaphone.is_enabled = Boolean(args);
        if (name === 'SetRobotEnabled') mixer.effects.current.robot.is_enabled = Boolean(args);
        if (name === 'SetHardTuneEnabled') mixer.effects.current.hard_tune.is_enabled = Boolean(args);
        if (name === 'SetFXEnabled') mixer.effects.is_enabled = Boolean(args);
        if (name === 'LoadEffectPreset') mixer.effects.preset_names[mixer.effects.active_preset] = args;
      }
      if (mixer.sampler) {
        if (name === 'SetActiveSamplerBank') mixer.sampler.active_bank = args;
        if (name === 'PlayNextSample') mixer.sampler.banks[args[0]][args[1]].is_playing = true;
        if (name === 'StopSamplePlayback') mixer.sampler.banks[args[0]][args[1]].is_playing = false;
      }
      break;
  }
}

async function currentSnapshot() {
  if (backend === 'utility' && utilityStatus) {
    utilityStatus = volumeHold.apply(utilityStatus);
    const found = firstMixer(utilityStatus);
    if (found) return snapshotBase(utilityStatus, found.serial, 'connected');
  }
  return probe();
}

function currentDisplays() {
  return screen.getAllDisplays().map((display) => ({
    workArea: display.workArea,
    bounds: display.bounds,
  }));
}

function rememberBounds() {
  if (!win || win.isDestroyed() || win.isMinimized() || !intendedBounds) return;
  const actual = win.getContentBounds();
  const bounds = actual.width > 0 ? actual : intendedBounds;
  intendedBounds = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
  settings = store.saveSettings({
    ...settings,
    windowBounds: {
      x: intendedBounds.x,
      y: intendedBounds.y,
      width: intendedBounds.width,
      height: intendedBounds.height,
    },
  });
}

function scheduleRememberBounds() {
  clearTimeout(boundsTimer);
  boundsTimer = setTimeout(rememberBounds, 250);
}

function noteUserBounds() {
  if (applyingBounds || !win || win.isDestroyed() || !intendedBounds) return;
  const actual = win.getContentBounds();
  // Window managers can nudge a frameless window by a few pixels after we size it.
  const nudged = Math.abs(actual.x - intendedBounds.x) <= 4
    && Math.abs(actual.y - intendedBounds.y) <= 4
    && Math.abs(actual.width - intendedBounds.width) <= 4
    && Math.abs(actual.height - intendedBounds.height) <= 4;
  if (nudged) return;
  intendedBounds = actual;
  scheduleRememberBounds();
}

function windowFits(bounds, area) {
  return bounds.width <= area.width
    && bounds.height <= area.height
    && bounds.x >= area.x
    && bounds.y >= area.y
    && bounds.x + bounds.width <= area.x + area.width
    && bounds.y + bounds.height <= area.y + area.height;
}

function placeWindow(bounds) {
  win.setContentSize(Math.max(320, Math.round(bounds.width)), Math.max(180, Math.round(bounds.height)));
  win.setPosition(Math.round(bounds.x), Math.round(bounds.y));
}

function applyWindowBounds(target) {
  applyingBounds = true;
  intendedBounds = {
    x: Math.round(target.x),
    y: Math.round(target.y),
    width: Math.round(target.width),
    height: Math.round(target.height),
  };
  let request = { ...intendedBounds };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    placeWindow(request);
    const actual = win.getContentBounds();
    const dx = actual.x - intendedBounds.x;
    const dy = actual.y - intendedBounds.y;
    const dw = actual.width - intendedBounds.width;
    const dh = actual.height - intendedBounds.height;
    if (!dx && !dy && !dw && !dh) break;
    request = {
      x: request.x - dx,
      y: request.y - dy,
      width: request.width - dw,
      height: request.height - dh,
    };
  }
  applyingBounds = false;
}

function clampWindowToDisplay() {
  if (!win || win.isDestroyed()) return;
  const display = screen.getDisplayMatching(win.getBounds());
  const area = display.workArea;
  // A resize that already happened must win over the launch size. The window
  // can be resized before it is shown, and a later ready-to-show clamp must
  // not put the launch size back or the skin never refits.
  const actual = win.getContentBounds();
  const launch = intendedBounds || fitSixteenNine(area);
  const resized = actual.width > 0 && (
    Math.abs(actual.width - launch.width) > 4
    || Math.abs(actual.height - launch.height) > 4
  );
  let target = (resized || (win.isVisible() && actual.width > 0))
    ? { x: actual.x, y: actual.y, width: actual.width, height: actual.height }
    : launch;
  if (target.width > area.width || target.height > area.height) target = fitSixteenNine(area);
  else target = clampToWorkArea(target, area);
  applyWindowBounds(target);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = win.getContentBounds();
    if (windowFits(actual, area)) return;
    const overflowW = Math.max(
      0,
      actual.width - area.width,
      area.x - actual.x,
      actual.x + actual.width - (area.x + area.width),
    );
    const overflowH = Math.max(
      0,
      actual.height - area.height,
      area.y - actual.y,
      actual.y + actual.height - (area.y + area.height),
    );
    if (!overflowW && !overflowH) {
      applyWindowBounds(clampToWorkArea({ ...intendedBounds, x: actual.x, y: actual.y }, area));
      continue;
    }
    target = {
      ...(intendedBounds || fitSixteenNine(area)),
    };
    target.width = Math.max(320, Math.min(target.width, area.width) - Math.max(overflowW, 1));
    target.height = Math.max(180, Math.min(Math.floor(target.width * 9 / 16), area.height));
    applyWindowBounds(clampToWorkArea(target, area));
  }
}

function httpUrl(value) {
  try {
    const parsed = new URL(String(value || ''));
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
  } catch (err) { /* reject anything that is not an http(s) URL */ }
  return '';
}

function isAppNavigation(url) {
  const value = String(url || '');
  if (!value.startsWith('file:')) return false;
  try {
    const filePath = path.normalize(fileURLToPath(value.split('#')[0].split('?')[0]));
    const appDir = path.normalize(path.join(__dirname, '..', 'renderer'));
    return filePath === path.join(appDir, 'index.html') || filePath.startsWith(`${appDir}${path.sep}`);
  } catch (err) {
    return false;
  }
}

function openHttpExternal(url) {
  const href = httpUrl(url);
  if (!href || testing) return;
  shell.openExternal(href).catch((err) => logLine(`open external failed ${err.message}`));
}

function guardWebContents(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    openHttpExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isAppNavigation(url)) return;
    event.preventDefault();
    openHttpExternal(url);
  });
}

function createWindow() {
  const primary = screen.getPrimaryDisplay();
  const bounds = launchBounds(settings.windowBounds, primary.workArea, currentDisplays());
  win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: Math.min(640, bounds.width),
    minHeight: Math.min(360, bounds.height),
    useContentSize: true,
    frame: false,
    backgroundColor: '#000000',
    show: false,
    icon: iconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  intendedBounds = bounds;
  let booted = false;
  const startBoot = () => {
    if (booted || restoreOnly) return;
    booted = true;
    bootControl().then(async () => {
      const snap = await probe();
      publishStatus(snap);
    }).catch((err) => logLine(`boot control failed ${err.message}`));
  };
  win.webContents.once('did-finish-load', startBoot);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    clampWindowToDisplay();
    win.show();
    clampWindowToDisplay();
    rememberBounds();
  });
  win.on('resize', () => {
    noteUserBounds();
    publishClientSize();
  });
  win.on('move', noteUserBounds);
  win.on('close', (event) => {
    rememberBounds();
    if (exitRestoreFinished || (!exitRestoreNeeded() && !exitRestoreRunning)) return;
    event.preventDefault();
    runExitRestore('close').finally(() => {
      if (win && !win.isDestroyed()) win.close();
      else app.quit();
    });
  });
  win.on('query-session-end', (event) => {
    if (!exitRestoreNeeded() && !exitRestoreRunning) return;
    event.preventDefault();
    runExitRestore('session-end').finally(() => app.quit());
  });
  win.on('session-end', () => {
    runExitRestore('session-end').catch((err) => logLine(`session-end restore failed ${err.message}`));
  });
  win.on('focus', () => {
    refreshSystemCheckLive().then(() => {
      if (win && !win.isDestroyed()) win.webContents.send('prox:focus');
      return probe();
    }).then((snap) => publishStatus(snap)).catch((err) => logLine(`focus probe failed ${err.message}`));
  });
  win.webContents.on('did-finish-load', publishClientSize);
  win.webContents.setZoomFactor(1);
  win.webContents.setVisualZoomLevelLimits(1, 1);
  watchClientSize();
  win.on('closed', () => {
    if (clientSizeTimer) clearInterval(clientSizeTimer);
    clientSizeTimer = null;
  });
}

function publishClientSize() {
  if (!win || win.isDestroyed()) return;
  const size = win.getContentSize();
  lastClientSize = `${size[0]}x${size[1]}`;
  const display = screen.getDisplayMatching(win.getBounds());
  win.webContents.send('prox:client-size', {
    width: size[0],
    height: size[1],
    scaleFactor: display.scaleFactor || 1,
  });
}

function watchClientSize() {
  if (clientSizeTimer) clearInterval(clientSizeTimer);
  clientSizeTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const size = win.getContentSize();
    if (`${size[0]}x${size[1]}` === lastClientSize) return;
    publishClientSize();
  }, 400);
}

function sampleResponse(data, mime, rangeHeader) {
  const headers = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  };
  const match = rangeHeader && /bytes=(\d*)-(\d*)/.exec(rangeHeader);
  if (!match) {
    headers['Content-Length'] = String(data.length);
    return new Response(data, { status: 200, headers });
  }
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : data.length - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= data.length || end < start) {
    return new Response('Range not satisfiable.', {
      status: 416,
      headers: { ...headers, 'Content-Range': `bytes */${data.length}` },
    });
  }
  const slice = data.subarray(start, Math.min(end, data.length - 1) + 1);
  headers['Content-Length'] = String(slice.length);
  headers['Content-Range'] = `bytes ${start}-${start + slice.length - 1}/${data.length}`;
  return new Response(slice, { status: 206, headers });
}

function registerSampleProtocol() {
  protocol.handle('prox-sample', (request) => {
    try {
      const url = new URL(request.url);
      const parts = url.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
      const bank = parts[0];
      const pad = parts[1];
      const payload = samples.samplePayload(bank, pad, settings);
      if (!payload.ok) {
        logLine(`playback ${bank || '?'}:${pad || '?'} missing sample`);
        return new Response('Sample file is missing.', { status: 404 });
      }
      // Read through Node so packed asar files and unpacked copies both play.
      const data = fs.readFileSync(payload.file);
      return sampleResponse(data, payload.mime, request.headers.get('range'));
    } catch (err) {
      logLine(`playback protocol failed ${err.message}`);
      return new Response(err.message || 'Sample playback failed.', { status: 500 });
    }
  });
}

function trayIcon() {
  const file = iconPath();
  if (!file) return nativeImage.createEmpty();
  return nativeImage.createFromPath(file);
}

function trayMenuTemplate() {
  const prox = settings.controlMode !== 'official';
  return [
    { id: 'toggle', label: prox ? 'Switch to Official app' : 'Switch to Pro X control', click: () => { toggleControl('tray'); } },
    { id: 'restore', label: 'Restore official app now', click: () => { switchToOfficial('tray-restore'); } },
    { type: 'separator' },
    { id: 'show', label: 'Show Pro X', click: () => { if (win) { win.show(); win.focus(); } } },
    { id: 'quit', label: 'Quit', click: () => app.quit() },
  ];
}

function refreshTray() {
  if (!trayAlive()) return;
  try {
    const prox = settings.controlMode !== 'official';
    tray.setToolTip(prox ? 'GoXLR Pro X — Pro X control' : 'GoXLR Pro X — Official app');
    tray.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate()));
  } catch (err) {
    logLine(`tray refresh failed ${err && err.message ? err.message : err}`);
  }
}

function createTray() {
  if (tray || testing) return;
  try {
    tray = new Tray(trayIcon());
    tray.on('click', () => {
      try {
        if (win && !win.isDestroyed()) {
          win.show();
          win.focus();
        }
      } catch (err) {
        logLine(`tray click failed ${err && err.message ? err.message : err}`);
      }
    });
    refreshTray();
  } catch (err) {
    logLine(`tray unavailable ${err.message}`);
  }
}

function registerRestoreHotkey() {
  const accel = settings.restoreHotkey || 'Control+Alt+Shift+G';
  try {
    globalShortcut.unregisterAll();
    const ok = globalShortcut.register(accel, () => {
      logLine(`hotkey restore ${accel}`);
      switchToOfficial('hotkey');
    });
    logLine(ok ? `restore hotkey ${accel}` : `restore hotkey failed ${accel}`);
    return ok;
  } catch (err) {
    logLine(`restore hotkey failed ${accel} ${err.message}`);
    if (accel !== 'Control+Alt+Shift+G') {
      try {
        globalShortcut.register('Control+Alt+Shift+G', () => {
          logLine('hotkey restore Control+Alt+Shift+G');
          switchToOfficial('hotkey');
        });
      } catch (fallbackErr) {
        logLine(`restore hotkey failed Control+Alt+Shift+G ${fallbackErr.message}`);
      }
    }
    return false;
  }
}

async function toggleControl(reason) {
  if (settings.controlMode === 'official' || readOnly) return switchToProx(reason);
  return switchToOfficial(reason);
}

function holdsMixerControl() {
  return Boolean(
    (settings && settings.controlMode === 'prox')
    || controlArmed
    || (settings && settings.leftInControl)
    || backend === 'utility'
  );
}

function waitForLaunchTakeoverChoice(ms) {
  launchTakeoverPending = true;
  notice = 'Taking control in 3 seconds. Cancel to stay with the official app.';
  publishStatus(cachedSnapshot('launch-takeover'));
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      launchTakeoverCancel = null;
      launchTakeoverPending = false;
      resolve(false);
    }, ms);
    launchTakeoverCancel = () => {
      clearTimeout(timer);
      launchTakeoverCancel = null;
      launchTakeoverPending = false;
      resolve(true);
    };
  });
}

async function bootControl() {
  if (restoreOnly) return;
  if (consumePanicRelease()) {
    readOnly = true;
    return;
  }
  const crashLeft = Boolean(settings.leftInControl);
  if (await offerRestoreAfterCrash()) {
    await switchToOfficial('next-launch');
    return;
  }
  if (settings.leftInControl) {
    settings = store.saveSettings({ ...settings, leftInControl: false });
  }
  // Tests keep the saved control mode so the suite can drive the mixer.
  if (testing) return;
  // A crash prompt choice of Keep Pro X control is an explicit decision for this launch.
  if (crashLeft && settings.controlMode === 'prox') {
    await takeover('launch');
    return;
  }
  readOnly = true;
  settings = store.saveSettings({ ...settings, controlMode: 'official', leftInControl: false });
  if (!settings.takeControlOnStart) {
    logLine('launch official mode');
    return;
  }
  const cancelled = await waitForLaunchTakeoverChoice(3000);
  if (cancelled) {
    notice = 'Staying with the official app.';
    logLine('launch takeover cancelled');
    publishStatus(cachedSnapshot('launch-cancelled'));
    return;
  }
  notice = '';
  const take = await confirmTakeover();
  if (!take) {
    readOnly = true;
    settings = store.saveSettings({ ...settings, controlMode: 'official', leftInControl: false });
    return;
  }
  await takeover('launch');
}

process.on('uncaughtException', (err) => {
  try { logLine(`uncaught ${err && err.stack ? err.stack : err}`); } catch (logErr) { /* keep running */ }
});
process.on('unhandledRejection', (err) => {
  try { logLine(`unhandled ${err && err.stack ? err.stack : err}`); } catch (logErr) { /* keep running */ }
});

if (!testing && !restoreOnly) {
  const locked = app.requestSingleInstanceLock();
  if (!locked) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });
  }
}

if (restoreOnly) {
  app.whenReady().then(async () => {
    settings = store.loadSettings();
    const result = await restoreOfficial({
      host: settings.host || '127.0.0.1',
      port: Number(settings.port) || 14564,
      reason: 'cli-restore',
      log: logLine,
    });
    app.exit(result.ok ? 0 : 1);
  });
} else app.whenReady().then(async () => {
  app.on('web-contents-created', (_event, contents) => guardWebContents(contents));
  if (process.platform === 'win32') app.setAppUserModelId('com.goxlrprox.unified');
  registerSampleProtocol();
  logLine('app started');
  cachedDaemon = findDaemon();
  if (cachedDaemon) logLine(`utility daemon ${cachedDaemon.exe}`);
  audioBridge = new WasapiBridge({ log: logLine });
  audioBridge.start();
  officialLink = new OfficialAppLink({
    port: process.env.GOXLR_PROX_OFFICIAL_PORT == null || process.env.GOXLR_PROX_OFFICIAL_PORT === ''
      ? 6805
      : Number(process.env.GOXLR_PROX_OFFICIAL_PORT),
    log: logLine,
    onChange: () => {
      if (!win || win.isDestroyed() || backend === 'utility') return;
      probe().then((snap) => {
        if (win && !win.isDestroyed()) win.webContents.send('prox:status', snap);
      });
    },
  });
  officialLink.start();
  createWindow();
  createTray();
  registerRestoreHotkey();
  pollTimer = setInterval(async () => {
    if (!win || win.isDestroyed()) return;
    const snap = await probe();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('prox:status', snap);
  }, 1000);
  let lastMeterLog = 0;
  const pollUtilityMic = async () => {
    if (micPollBusy) return;
    micPollBusy = true;
    try {
      await readDaemonMicLevel();
    } finally {
      micPollBusy = false;
    }
  };
  meterTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !audioBridge) return;
    releaseAfterPanic();
    metersPaused = win.isMinimized() || !win.isVisible();
    if (metersPaused) return;
    pollUtilityMic();
    const snap = audioBridge.snapshot();
    const peaks = mergeMeterPeaks(snap.peaks, utilityMicDb);
    const wasapiSource = snap.source || 'none';
    const source = utilityMicDb == null ? wasapiSource : `${wasapiSource}+utility-mic`;
    win.webContents.send('prox:meters', { ...snap, peaks, source });
    if (Date.now() - lastMeterLog >= 1000) {
      lastMeterLog = Date.now();
      const sample = ['Mic', 'Music', 'Chat', 'Game', 'System'].map((channel) => `${channel}=${Number(peaks[channel] || 0).toFixed(3)}`).join(' ');
      logLine(`meters source=${source} backend=${backend} ${sample}`);
    }
  }, 33);
  openPhysicalDeck({ log: logLine }).then((deck) => { physicalDeck = deck; });
  refreshSystemCheckLive().catch((err) => logLine(`system check failed ${err.message}`));
  systemCheckTimer = setInterval(() => {
    const before = JSON.stringify(systemCheck && systemCheck.byId);
    refreshSystemCheckLive().then(() => {
      if (JSON.stringify(systemCheck && systemCheck.byId) === before) return;
      return probe().then((snap) => publishStatus(snap));
    }).catch((err) => logLine(`system check publish failed ${err.message}`));
  }, 3000);

  if (process.argv.includes('--screenshot')) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const fs = require('fs');
        const dir = process.env.GOXLR_PROX_SCREENSHOT_DIR || store.dataDir();
        fs.mkdirSync(dir, { recursive: true });
        if (process.env.GOXLR_PROX_SCREENSHOT_NATIVE) {
          win.setContentSize(1672, 941);
          await new Promise((r) => setTimeout(r, 200));
        }
        await win.webContents.executeJavaScript(`document.getElementById('banner-dismiss') && document.getElementById('banner-dismiss').click()`);
        await win.webContents.executeJavaScript('window.__proxFreeze && window.__proxFreeze()');
        await new Promise((r) => setTimeout(r, 300));
        const shot = async (name) => {
          const image = await win.capturePage();
          fs.writeFileSync(path.join(dir, name), image.toPNG());
        };
        await shot('01-home.png');
        await win.webContents.executeJavaScript(`document.querySelector('[data-mute-channel="Mic"]').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true}))`);
        await win.webContents.executeJavaScript(`document.querySelector('[data-mute-channel="Mic"]').click()`);
        await new Promise((r) => setTimeout(r, 400));
        await shot('02-mic-muted.png');
        await win.webContents.executeJavaScript(`document.querySelector('[data-page="routing"]').click()`);
        await new Promise((r) => setTimeout(r, 400));
        await shot('03-routing.png');
        app.quit();
      }, 1200);
    });
  }
});

let exitRestoreFinished = false;
let exitRestoreRunning = null;

function exitRestoreNeeded() {
  if (exitRestoreFinished) return false;
  return holdsMixerControl() || daemonStartedByProx || Boolean(settings && settings.daemonStartedByProx);
}

async function restoreOfficialBeforeExit(reason) {
  if (launchTakeoverCancel) launchTakeoverCancel();
  if (holdsMixerControl()) {
    logLine(`restore official before ${reason}`);
    if (switching) {
      const started = Date.now();
      while (switching && Date.now() - started < 4000) await sleep(50);
    }
    if (!switching) await switchToOfficial(reason);
    else {
      await restoreOfficial({
        host: utilityHost(),
        port: utilityPort(),
        reason,
        log: logLine,
      });
    }
    return;
  }
  if (daemonStartedByProx || (settings && settings.daemonStartedByProx)) {
    await stopDaemonStartedByProx(reason);
  }
}

async function runExitRestore(reason) {
  if (exitRestoreFinished) return;
  if (exitRestoreRunning) return exitRestoreRunning;
  exitRestoreRunning = (async () => {
    try {
      await restoreOfficialBeforeExit(reason);
    } catch (err) {
      logLine(`exit restore error ${reason} ${err && err.message ? err.message : err}`);
      try {
        await restoreOfficial({
          host: utilityHost(),
          port: utilityPort(),
          reason: `${reason}-fallback`,
          log: logLine,
        });
        settings = store.saveSettings({
          ...settings,
          controlMode: 'official',
          leftInControl: false,
        });
        controlArmed = false;
        readOnly = true;
        live = false;
      } catch (fallbackErr) {
        logLine(`exit restore fallback error ${fallbackErr && fallbackErr.message ? fallbackErr.message : fallbackErr}`);
      }
    } finally {
      exitRestoreFinished = true;
      exitRestoreRunning = null;
    }
  })();
  return exitRestoreRunning;
}

function holdQuitForRestore(event, reason) {
  if (exitRestoreFinished) return false;
  if (!exitRestoreNeeded() && !exitRestoreRunning) return false;
  event.preventDefault();
  runExitRestore(reason).finally(() => app.quit());
  return true;
}

app.on('before-quit', (event) => {
  holdQuitForRestore(event, 'quit');
});

try {
  powerMonitor.on('shutdown', () => {
    runExitRestore('shutdown').catch((err) => logLine(`shutdown restore failed ${err.message}`));
  });
} catch (err) {
  // Session end on the window covers Windows shutdown and logoff.
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    runExitRestore(signal).finally(() => app.quit());
  });
}

app.on('will-quit', (event) => {
  if (holdQuitForRestore(event, 'will-quit')) return;
  globalShortcut.unregisterAll();
  destroyTray();
});

app.on('window-all-closed', () => {
  if (fs.existsSync(panicReleasePath())) {
    consumePanicRelease();
  } else if (settings.controlMode === 'prox' && (controlArmed || live || backend === 'utility')) {
    logLine('restoring official app after close');
  }
  if (pollTimer) clearInterval(pollTimer);
  if (meterTimer) clearInterval(meterTimer);
  if (systemCheckTimer) clearInterval(systemCheckTimer);
  if (utilityStream) utilityStream.close();
  if (officialLink) officialLink.stop();
  if (audioBridge) audioBridge.stop();
  if (physicalDeck && physicalDeck.close) physicalDeck.close();
  const finishClose = () => {
    destroyTray();
    app.quit();
  };
  if (!exitRestoreFinished && (exitRestoreNeeded() || exitRestoreRunning)) {
    runExitRestore('close').finally(finishClose);
    return;
  }
  finishClose();
});

ipcMain.handle('prox:bootstrap', async () => {
  if (backend === 'utility' && live && utilityStatus) return currentSnapshot();
  return probe();
});
ipcMain.handle('prox:open-setup-link', async () => {
  if (!testing) await shell.openExternal(UTILITY_RELEASES);
  else logLine(`test open ${UTILITY_RELEASES}`);
  return { ok: true };
});
ipcMain.handle('prox:system-check', async () => refreshSystemCheckLive());
ipcMain.handle('prox:open-download', async (_event, id) => {
  const url = downloadUrl(String(id || ''));
  if (!url) return { ok: false, error: 'Unknown download' };
  if (!testing) await shell.openExternal(url);
  logLine(`opened download page ${id}`);
  return { ok: true, url };
});
ipcMain.handle('prox:refresh', async () => currentSnapshot());

function commandNameOf(command) {
  return typeof command === 'string' ? command : Object.keys(command || {})[0];
}

async function runOfficialCommand(command) {
  const name = commandNameOf(command);
  const args = typeof command === 'string' ? undefined : command[name];
  const mixer = firstMixer(officialStatus).mixer;
  if (name === 'LoadProfile') {
    officialLink.loadProfile(args[0]);
    mixer.profile_name = args[0];
    return { ok: true, status: officialSnapshotStatus() };
  }
  if (name === 'SetRouter') {
    officialLink.setRoute(args[0], args[1], Boolean(args[2]));
    if (mixer.router[args[0]] && mixer.router[args[0]][args[1]] != null) {
      mixer.router[args[0]][args[1]] = Boolean(args[2]);
    }
    return { ok: true, status: officialSnapshotStatus() };
  }
  if (name === 'SetVolume') {
    const channel = args[0];
    const volume = Math.max(0, Math.min(255, Math.round(Number(args[1]) || 0)));
    mixer.levels.volumes[channel] = volume;
    pendingAudio[channel] = { until: Date.now() + 180, volume };
    if (audioBridge) audioBridge.setVolume(audioChannel(channel), volume / 255);
    logLine(`official volume ${channel} ${volume}`);
    return { ok: true, status: officialSnapshotStatus() };
  }
  if (name === 'SetFaderMuteState') {
    const fader = mixer.fader_status[args[0]];
    fader.mute_state = args[1];
    pendingAudio[fader.channel] = { until: Date.now() + 180 };
    if (audioBridge) audioBridge.setMute(audioChannel(fader.channel), args[1] !== 'Unmuted');
    logLine(`official mute ${fader.channel} ${args[1]}`);
    return { ok: true, status: officialSnapshotStatus() };
  }
  applyDemoCommand(firstMixer(officialStatus).serial, command);
  logLine(`official api cannot ${name}; kept local`);
  return { ok: true, status: officialSnapshotStatus(), localOnly: true };
}

ipcMain.handle('prox:command', async (_event, payload) => {
  const { serial, command, demo } = payload || {};
  const commandName = commandNameOf(command);
  logLine(`command ${backend} ${commandName}`);
  if (readOnly || settings.controlMode === 'official') {
    return { ok: false, error: 'Official app is in control. Pro X is read-only.', readOnly: true };
  }
  if (backend === 'official') return runOfficialCommand(command);
  if (!live || demo || backend === 'demo') {
    applyDemoCommand(serial, command);
    return { ok: true, demo: true, status: demoStatus, backend };
  }
  try {
    if (commandName === 'SetVolume') {
      const args = command.SetVolume;
      const exact = clampVolumeByte(args[1]);
      volumeHold.command(args[0], exact);
      command.SetVolume = [args[0], exact];
    }
    let guardStatus = utilityStatus;
    const sampleCommand = /Sample|Sampler/.test(commandName);
    if (!guardStatus || sampleCommand) {
      try { guardStatus = await client().getDevices(); } catch (err) { guardStatus = sampleCommand ? null : guardStatus; }
    }
    const guarded = guardUtilityCommand(guardStatus, serial, command);
    if (!guarded.ok) {
      logLine(`command blocked ${commandName} ${guarded.error}`);
      return { ok: false, error: guarded.error, blocked: true };
    }
    await client().send(serial, command);
    let status = await client().getDevices();
    if (commandName === 'SetVolume' || commandName === 'SetFaderMuteState' || commandName === 'SetCoughMuteState') {
      // Full-size faders are motorized. Read again after the Utility's settle window.
      await new Promise((resolve) => setTimeout(resolve, 280));
      status = await client().getDevices();
    }
    utilityStatus = volumeHold.apply(status);
    return { ok: true, demo: false, status: utilityStatus, backend };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('prox:toggle-control', async () => {
  const result = await toggleControl('title-bar');
  const snap = result && result.snap ? result.snap : await probe();
  return { ok: true, snap, elapsedMs: result && result.elapsedMs };
});

ipcMain.handle('prox:restore-official', async (_event, reason) => {
  const result = await switchToOfficial(reason || 'ui');
  return result;
});

ipcMain.handle('prox:ask-answer', async (_event, answer) => {
  const resolve = pendingAsk;
  pendingAsk = null;
  pendingAskSpec = null;
  if (resolve) resolve(Number(answer));
  return { ok: true };
});

ipcMain.handle('prox:ask-ready', async () => {
  rendererAskReady = true;
  if (pendingAskSpec) presentAsk(pendingAskSpec);
  return { ok: true };
});

ipcMain.handle('prox:mic-level', async () => {
  const audio = audioBridge ? audioBridge.snapshot() : null;
  const daemonLevel = await readDaemonMicLevel();
  if (daemonLevel != null && Number.isFinite(Number(daemonLevel))) {
    return { level: daemonLevel, source: 'utility' };
  }
  if (audio && audio.peaks && audio.peaks.Mic != null) {
    return { level: -60 + audio.peaks.Mic * 60, source: audio.source || 'wasapi' };
  }
  if (backend === 'demo') {
    const t = Date.now() / 400;
    return { level: -28 + Math.sin(t) * 10, source: 'demo' };
  }
  return { level: -72, source: 'none' };
});

ipcMain.handle('prox:meters', async () => (audioBridge ? audioBridge.snapshot() : { peaks: {}, volumes: {}, mutes: {} }));
ipcMain.handle('prox:deck-detect', async () => {
  try {
    const found = await openPhysicalDeck({ log: logLine });
    if (found && found.close) {
      try { found.close(); } catch (err) { /* detection only */ }
    }
    if (!found) return { ok: true, found: false, message: 'No Stream Deck found. The on-screen deck is ready.' };
    return { ok: true, found: true, message: 'Stream Deck found. The on-screen deck stays available.' };
  } catch (err) {
    logLine(`stream deck detect failed ${err.message}`);
    return { ok: true, found: false, message: 'No Stream Deck found. The on-screen deck is ready.' };
  }
});
ipcMain.handle('prox:deck-load', async () => loadDeck());
ipcMain.handle('prox:deck-save', async (_event, deck) => saveDeck(deck));
ipcMain.handle('prox:hotkey', async (_event, combo) => {
  logLine(`hotkey ${combo}`);
  return sendHotkey(combo);
});
ipcMain.handle('prox:open-target', async (_event, target) => {
  const value = String(target || '').trim();
  const href = httpUrl(value);
  logLine(`open ${value}`);
  if (!href) return { ok: false, error: 'Only http and https links can be opened.' };
  if (!testing) await shell.openExternal(href);
  return { ok: true };
});
ipcMain.handle('prox:save-recording', async (_event, payload) => {
  const dir = samples.samplesDir();
  const dest = path.join(dir, `${payload.bank}-${payload.pad}-recording.webm`);
  fs.writeFileSync(dest, Buffer.from(payload.bytes || []));
  return assignAndSave(payload.bank, payload.pad, dest);
});
ipcMain.handle('prox:clear-sample', async (_event, payload) => {
  const cleared = samples.clearSample(payload.bank, payload.pad, settings);
  settings = store.saveSettings({ ...settings, sampleFiles: cleared.sampleFiles, clearedSamples: cleared.clearedSamples });
  logLine(`clear sample ${payload.bank}:${payload.pad}`);
  return { ok: true, catalog: samples.catalog(settings) };
});
ipcMain.handle('prox:log', async (_event, message) => {
  logLine(message);
  return { ok: true };
});

ipcMain.handle('prox:cancel-launch-takeover', async () => {
  if (launchTakeoverCancel) launchTakeoverCancel();
  launchTakeoverPending = false;
  notice = 'Staying with the official app.';
  readOnly = true;
  settings = store.saveSettings({ ...settings, controlMode: 'official', leftInControl: false });
  return cachedSnapshot('launch-cancelled');
});

ipcMain.handle('prox:save-settings', async (_event, next) => {
  const incoming = next && typeof next === 'object' ? next : {};
  const host = String(incoming.host == null ? settings.host : incoming.host).trim() || '127.0.0.1';
  const port = Number(incoming.port == null ? settings.port : incoming.port);
  const restoreHotkey = String(incoming.restoreHotkey == null ? settings.restoreHotkey : incoming.restoreHotkey).trim() || 'Control+Alt+Shift+G';
  if (!/^[A-Za-z0-9.-]+$/.test(host)) {
    return { ...settings, error: 'Enter a host name or IP address.' };
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ...settings, error: 'Enter a port from 1 to 65535.' };
  }
  const previous = settings;
  settings = store.saveSettings({ ...settings, ...incoming, host, port, restoreHotkey });
  if (!registerRestoreHotkey()) {
    settings = store.saveSettings({ ...previous });
    registerRestoreHotkey();
    return { ...settings, error: 'Enter a restore hotkey such as Control+Alt+Shift+G.' };
  }
  return settings;
});

ipcMain.handle('prox:export-profile', async () => {
  const fs = require('fs');
  const snap = await currentSnapshot();
  const serial = snap.serial || Object.keys(snap.status.mixers || {})[0];
  const mixer = snap.status.mixers[serial];
  const dir = path.join(store.dataDir(), 'exports');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${(mixer && mixer.profile_name) || 'profile'}-export.json`);
  fs.writeFileSync(file, JSON.stringify({ exportedAt: new Date().toISOString(), serial, mixer }, null, 2));
  return { ok: true, file };
});

ipcMain.handle('prox:import-profiles', async () => store.importOfficialProfiles());
ipcMain.handle('prox:open-data-folder', async () => {
  store.saveSettings(settings);
  if (!testing) await shell.openPath(store.dataDir());
  else logLine('test open data folder');
  return store.dataDir();
});

ipcMain.handle('prox:set-demo-device', async (_event, deviceType) => {
  settings = store.saveSettings({ ...settings, demoDevice: deviceType === 'Mini' ? 'Mini' : 'Full' });
  demoStatus = createStatus({ deviceType: settings.demoDevice });
  return currentSnapshot();
});

ipcMain.handle('prox:window', async (_event, action) => {
  if (!win) return;
  if (action === 'min') win.minimize();
  if (action === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
  if (action === 'close') win.close();
});

ipcMain.handle('prox:window-drag', async (_event, point) => {
  if (!win || !point) return;
  if (point.phase === 'start') {
    const [x, y] = win.getPosition();
    dragOffset = { x: point.screenX - x, y: point.screenY - y };
    return;
  }
  if (point.phase === 'move' && dragOffset) {
    win.setPosition(Math.round(point.screenX - dragOffset.x), Math.round(point.screenY - dragOffset.y));
  }
  if (point.phase === 'end') dragOffset = null;
});

ipcMain.handle('prox:sample-catalog', async () => samples.catalog(settings));
ipcMain.handle('prox:log-playback', async (_event, entry) => {
  const bank = entry && entry.bank ? entry.bank : '?';
  const pad = entry && entry.pad ? entry.pad : '?';
  const name = entry && entry.name ? entry.name : 'unknown';
  const status = entry && entry.status ? entry.status : 'unknown';
  const detail = entry && entry.detail ? ` ${entry.detail}` : '';
  const file = logLine(`playback ${bank}:${pad} ${name} ${status}${detail}`);
  return { ok: true, file };
});

ipcMain.handle('prox:tray-items', async () => {
  if (!testing) return [];
  return trayMenuTemplate().filter((item) => item.id).map((item) => ({ id: item.id, label: item.label }));
});

async function activateTrayItem(id) {
  const item = trayMenuTemplate().find((entry) => entry.id === id);
  if (!item || !item.click) return { ok: false, error: 'Unknown tray item' };
  await item.click();
  return { ok: true, id, label: item.label };
}

if (testing) {
  global.__proxTrayItems = () => trayMenuTemplate().filter((item) => item.id).map((item) => ({ id: item.id, label: item.label }));
  global.__proxTrayActivate = (id) => activateTrayItem(id);
  global.__proxDestroyTray = () => {
    try {
      if (!trayAlive()) tray = new Tray(trayIcon());
      tray.destroy();
      return Boolean(tray && tray.isDestroyed());
    } catch (err) {
      logLine(`test tray destroy failed ${err && err.message ? err.message : err}`);
      return false;
    }
  };
}

ipcMain.handle('prox:tray-activate', async (_event, id) => {
  if (!testing) return { ok: false, error: 'Tray test hook is only available in tests.' };
  return activateTrayItem(id);
});

ipcMain.handle('prox:choose-sample', async (_event, payload) => {
  if (testing) {
    logLine(`test choose sample ${payload && payload.bank}:${payload && payload.pad}`);
    return { ok: true, canceled: true };
  }
  const result = await dialog.showOpenDialog(win, {
    title: 'Choose a sound for this pad',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'ogg', 'm4a', 'flac'] }],
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return assignAndSave(payload.bank, payload.pad, result.filePaths[0]);
});

ipcMain.handle('prox:assign-sample', async (_event, payload) => {
  if (!process.env.GOXLR_PROX_TEST) return { ok: false, error: 'Sample assignment from a path is only available in tests.' };
  return assignAndSave(payload.bank, payload.pad, payload.filePath);
});

function assignAndSave(bank, pad, filePath) {
  const assigned = samples.assignSample(bank, pad, filePath, settings);
  if (!assigned.ok) return assigned;
  settings = store.saveSettings({
    ...settings,
    sampleFiles: assigned.sampleFiles,
    clearedSamples: assigned.clearedSamples || settings.clearedSamples,
  });
  return { ...assigned, sample: samples.samplePayload(bank, pad, settings) };
}
