'use strict';

const fs = require('fs');
const path = require('path');
const {
  stopUtilityDaemon,
  spawnUpdateDismissHelper,
  relaunchOfficialApp,
} = require('./control');
const { dataDir } = require('./store');

function restoreLog(line) {
  try {
    const file = path.join(dataDir(), 'logs', 'restore.log');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch (err) {
    // Restore must finish even if the log folder cannot be written.
  }
}

/**
 * Stop the GoXLR Utility daemon and relaunch the official GoXLR App.
 * Does not touch GoXLRAudioCplApp or the audio driver.
 */
async function restoreOfficial(options = {}) {
  const started = Date.now();
  const host = options.host || '127.0.0.1';
  const port = Number(options.port) || 14564;
  const reason = options.reason || 'restore';
  const log = options.log || (() => {});
  log(`restore start ${reason}`);
  restoreLog(`restore start ${reason}`);

  const stopped = await stopUtilityDaemon(host, port);
  // Open the official app directly. A second launch focuses the existing window.
  const relaunched = await relaunchOfficialApp(log);
  const launched = relaunched.launched || { ok: false };
  // Popup dismissal runs detached so stop-and-launch stays fast.
  if (launched.ok && !launched.skipped && !launched.marker) {
    spawnUpdateDismissHelper(log);
  }

  if (Date.now() - started > 5000) {
    restoreLog(`restore slow ${reason} ${Date.now() - started}ms`);
  }

  const elapsedMs = Date.now() - started;
  const result = {
    ok: Boolean(stopped.ok && launched.ok && relaunched.running),
    elapsedMs,
    stopped,
    launched,
    officialRunning: Boolean(relaunched.running),
    reason,
  };
  const summary = `restore done ${reason} ${elapsedMs}ms ok=${result.ok}`;
  log(summary);
  restoreLog(summary);
  return result;
}

module.exports = { restoreOfficial, restoreLog };
