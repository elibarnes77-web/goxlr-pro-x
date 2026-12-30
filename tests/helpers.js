'use strict';

const fs = require('fs');
const path = require('path');

function writeToneWav(file) {
  const sampleRate = 8000;
  const samples = 48000;
  const dataSize = samples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples; i += 1) {
    buffer.writeInt16LE(Math.round(Math.sin(i / 6) * 8000), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buffer);
  return file;
}

function proxSettings(extra = {}) {
  return {
    host: '127.0.0.1',
    port: 1,
    bannerDismissed: true,
    setupSeen: true,
    controlMode: 'prox',
    takeoverConfirmed: true,
    ...extra,
  };
}

function seedPad(dataDir, bank, pad, fileName) {
  const samples = path.join(dataDir, 'samples');
  writeToneWav(path.join(samples, fileName));
  return { [`${bank}:${pad}`]: fileName };
}

async function waitForWindow(app) {
  if (!app) return;
  let timer;
  try {
    await Promise.race([
      app.evaluate(async ({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0];
        const started = Date.now();
        while (window && !window.isDestroyed() && !window.isVisible() && Date.now() - started < 20000) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        if (window && !window.isDestroyed() && !window.isVisible()) window.show();
        if (window && !window.isDestroyed() && window.isMinimized()) window.restore();
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('window show timeout')), 25000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function evalSoon(win, fn, ms = 30000) {
  let timer;
  try {
    return await Promise.race([
      win.evaluate(fn),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('evaluate timeout')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function layoutReady(win) {
  return evalSoon(win, () => {
    const laidOut = (el) => {
      if (!el) return false;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    };
    if (!document.body || document.body.dataset.proxReady !== '1') return false;
    if (laidOut(document.querySelector('#setup-recheck'))) return true;
    return laidOut(document.querySelector('[data-cap="Mic"]')) && laidOut(document.querySelector('#control-toggle'));
  });
}

async function waitForBoot(win, app) {
  const readyStarted = Date.now();
  let ready = false;
  while (Date.now() - readyStarted < 180000) {
    try {
      ready = await evalSoon(win, () => Boolean(document.body && document.body.dataset.proxReady === '1'));
    } catch (err) {
      if (/crashed|closed/i.test(String(err && err.message))) throw err;
      ready = false;
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('Pro X did not finish starting');
  await waitForWindow(app);
  const started = Date.now();
  while (Date.now() - started < 180000) {
    if (await layoutReady(win).catch(() => false)) return;
    await waitForWindow(app).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Pro X window never got a layout box');
}

async function waitForBox(win, selector, timeout = 20000) {
  const locator = win.locator(selector).first();
  await locator.waitFor({ state: 'visible', timeout });
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const box = await locator.boundingBox();
    if (box && box.width > 0 && box.height > 0) return box;
    await win.waitForTimeout(50);
  }
  throw new Error(`${selector} never got a layout box`);
}

function skipNavigationWaits(win) {
  const raw = win.locator.bind(win);
  win.locator = (selector, options) => {
    const loc = raw(selector, options);
    const click = loc.click.bind(loc);
    loc.click = (opts = {}) => click({ noWaitAfter: true, timeout: 45000, ...opts });
    return loc;
  };
}

async function launchProx(electron, root, dataDir, extraEnv = {}, args = ['.']) {
  const app = await electron.launch({
    args,
    cwd: root,
    timeout: 180000,
    env: {
      ...process.env,
      GOXLR_PROX_DATA: dataDir,
      GOXLR_PROX_TEST: '1',
      GOXLR_PROX_OFFICIAL_PORT: '0',
      DISPLAY: process.env.DISPLAY || ':1',
      ...extraEnv,
    },
  });
  try {
    const win = await app.firstWindow({ timeout: 180000 });
    skipNavigationWaits(win);
    await waitForBoot(win, app);
    return { app, win };
  } catch (err) {
    await closeApp(app);
    throw err;
  }
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return false;
  }
}

async function closeApp(app) {
  if (!app) return;
  let proc = null;
  try { proc = typeof app.process === 'function' ? app.process() : null; } catch (err) { proc = null; }
  const pid = proc && proc.pid;
  await Promise.race([
    app.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 8000)),
  ]);
  if (pid && pidAlive(pid)) {
    const started = Date.now();
    while (pidAlive(pid) && Date.now() - started < 2000) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  if (pid && pidAlive(pid)) {
    try { process.kill(pid, 'SIGKILL'); } catch (err) { /* already gone */ }
  }
  if (pid) {
    const started = Date.now();
    while (pidAlive(pid) && Date.now() - started < 3000) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 120));
}

module.exports = {
  writeToneWav,
  proxSettings,
  seedPad,
  closeApp,
  waitForBoot,
  waitForBox,
  launchProx,
};
