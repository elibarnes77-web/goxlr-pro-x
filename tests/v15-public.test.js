'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { _electron: electron } = require('playwright');
const { scanSystem, downloadUrl, DOWNLOADS, officialUninstall, parseUninstallDump } = require('../src/app/system-check');
const { startDaemon, findDaemon } = require('../src/app/control');
const { defaultProfile } = require('../src/app/streamdeck-store');
const { proxSettings, seedPad, closeApp, waitForBoot, waitForBox, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');
const AUDIO = new Set(['.wav', '.mp3', '.ogg', '.flac', '.m4a', '.aac', '.wma']);
const PERSONAL = [
  /eliba/i,
  /S1906/i,
  /Allwhite/i,
  /The Note/,
  /OneDrive/i,
  /elibarnes(?!77\.com)/i,
];

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

function writeFixture(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

async function launch(dataDir, extraEnv = {}) {
  return launchProx(electron, ROOT, dataDir, extraEnv);
}

describe('v1.0.0 privacy and default layout', () => {
  it('ships no personal paths and no bundled audio', () => {
    const files = walk(ROOT);
    const hits = [];
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (AUDIO.has(ext)) hits.push(`audio ${path.relative(ROOT, file)}`);
      if (file.endsWith(`${path.sep}tests${path.sep}v15-public.test.js`)) continue;
    if (!/\.(js|json|md|html|css|c|cmd|vbs|txt|py)$/i.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8')
        .replace(/Made by Eli Barnes/g, '')
        .replace(/elibarnes77\.com/g, '');
      for (const pattern of PERSONAL) {
        if (pattern.test(text)) hits.push(`${pattern} in ${path.relative(ROOT, file)}`);
      }
    }
    assert.deepEqual(hits, []);
    const keys = defaultProfile().pages[0].keys.map((key) => key.label);
    assert.deepEqual(keys, ['Mic Mute', 'Cough', 'Chat', 'Music', 'Game', 'Bank', 'Intro', 'Stop', 'Record', 'Profile', 'System', 'Lights', 'FX', 'Folder', 'Multi']);
    assert.equal(defaultProfile().pages[0].keys.find((key) => key.label === 'Record').action, 'record');
    assert.equal(JSON.stringify(defaultProfile()).includes('8766'), false);
    assert.equal(JSON.stringify(defaultProfile()).includes('Streaming'), false);
  });
});

describe('v1.0.0 system check detection', () => {
  it('reports nothing found, then installed, running, and daemon stopped', () => {
    const dir = tempDir('check');
    const fixture = path.join(dir, 'system.json');
    const previous = process.env.GOXLR_PROX_SYSTEM_FIXTURE;
    process.env.GOXLR_PROX_SYSTEM_FIXTURE = fixture;
    try {
      writeFixture(fixture, {});
      let scan = scanSystem();
      assert.equal(scan.byId.official.status, 'Not found');
      assert.equal(scan.byId.utility.status, 'Not found');
      assert.equal(scan.byId.streamdeck.status, 'Not found');
      assert.equal(scan.byId.obs.status, 'Not found');

      writeFixture(fixture, {
        official: { installed: true, version: '1.8.0', running: false },
        utility: { installed: true, version: '1.2.4', running: false, daemonRunning: false },
        streamdeck: { installed: true, version: '6.9', running: true },
        obs: { installed: true, version: '31.0', running: false },
      });
      scan = scanSystem();
      assert.equal(scan.byId.official.status, 'Installed (1.8.0)');
      assert.match(scan.byId.utility.detail, /Pro X can start it/);
      assert.equal(scan.byId.streamdeck.status, 'Running (6.9)');
      assert.equal(scan.byId.streamdeck.detail, '');
      assert.equal(scan.byId.obs.status, 'Installed (31.0)');
      assert.equal(scan.byId.obs.detail, '');
      assert.equal(scan.utilityReady, true);

      writeFixture(fixture, {
        official: { installed: true, version: '1.8.0', running: false },
        utility: { installed: true, version: '1.2.4', running: false, daemonRunning: false },
        streamdeck: { installed: true, version: '6.9', running: false },
        obs: { installed: true, version: '31.0', running: false },
      });
      scan = scanSystem();
      assert.equal(scan.byId.streamdeck.status, 'Installed (6.9)');
      assert.equal(scan.byId.streamdeck.detail, '');
      assert.equal(scan.byId.obs.detail, '');
      assert.match(scan.byId.utility.detail, /Pro X can start it/);

      writeFixture(fixture, {
        official: { installed: false },
        utility: { installed: false },
        streamdeck: { installed: false },
        obs: { installed: false },
      });
      scan = scanSystem();
      assert.equal(scan.utilityReady, false);
      assert.equal(scan.byId.obs.status, 'Not found');
    } finally {
      if (previous == null) delete process.env.GOXLR_PROX_SYSTEM_FIXTURE;
      else process.env.GOXLR_PROX_SYSTEM_FIXTURE = previous;
    }
  });

  it('finds Utility and the official app from install folders and PATH', () => {
    const dir = tempDir('paths');
    const utilityDir = path.join(dir, 'GoXLR Utility');
    const official = path.join(dir, 'GoXLR App.exe');
    const pathDir = path.join(dir, 'bin');
    fs.mkdirSync(utilityDir);
    fs.mkdirSync(pathDir);
    fs.writeFileSync(path.join(utilityDir, 'goxlr-daemon.exe'), 'daemon');
    fs.writeFileSync(official, 'official');
    fs.writeFileSync(path.join(pathDir, 'obs64.exe'), 'obs');
    const previous = {
      fixture: process.env.GOXLR_PROX_SYSTEM_FIXTURE,
      utility: process.env.GOXLR_PROX_UTILITY_DIR,
      official: process.env.GOXLR_PROX_OFFICIAL_EXE,
      path: process.env.PATH,
    };
    delete process.env.GOXLR_PROX_SYSTEM_FIXTURE;
    process.env.GOXLR_PROX_UTILITY_DIR = utilityDir;
    process.env.GOXLR_PROX_OFFICIAL_EXE = official;
    process.env.PATH = `${pathDir}${path.delimiter}${previous.path || ''}`;
    try {
      const scan = scanSystem();
      assert.equal(scan.byId.utility.installed, true);
      assert.equal(scan.byId.official.installed, true);
      assert.equal(scan.byId.obs.installed, true);
      assert.match(scan.byId.utility.detail, /Pro X can start it/);
    } finally {
      if (previous.fixture == null) delete process.env.GOXLR_PROX_SYSTEM_FIXTURE;
      else process.env.GOXLR_PROX_SYSTEM_FIXTURE = previous.fixture;
      if (previous.utility == null) delete process.env.GOXLR_PROX_UTILITY_DIR;
      else process.env.GOXLR_PROX_UTILITY_DIR = previous.utility;
      if (previous.official == null) delete process.env.GOXLR_PROX_OFFICIAL_EXE;
      else process.env.GOXLR_PROX_OFFICIAL_EXE = previous.official;
      process.env.PATH = previous.path;
    }
  });

  it('starts an installed Utility daemon that is not running', () => {
    const dir = tempDir('daemon');
    const exe = path.join(dir, 'goxlr-daemon.exe');
    fs.writeFileSync(exe, '#!/bin/sh\nsleep 20\n');
    fs.chmodSync(exe, 0o755);
    const found = findDaemon([dir]);
    assert.equal(found.exe, exe);
    const previous = process.env.GOXLR_PROX_ALLOW_SPAWN;
    process.env.GOXLR_PROX_ALLOW_SPAWN = '1';
    const started = startDaemon(found);
    if (previous == null) delete process.env.GOXLR_PROX_ALLOW_SPAWN;
    else process.env.GOXLR_PROX_ALLOW_SPAWN = previous;
    assert.equal(started.ok, true);
    assert.ok(started.pid);
    try { process.kill(started.pid); } catch (err) { /* already exited */ }
  });

  it('reads install records from one uninstall listing', () => {
    const { parseUninstallDump } = require('../src/app/system-check');
    const entries = parseUninstallDump([
      'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR',
      '    DisplayName    REG_SZ    GoXLR',
      '    DisplayVersion    REG_SZ    1.8.0',
      '    InstallLocation    REG_SZ    C:\\Program Files\\TC-Helicon\\GOXLR',
      'HKEY_CURRENT_USER\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR Utility',
      '    DisplayName    REG_SZ    GoXLR Utility',
      '    DisplayVersion    REG_SZ    1.2.4',
      '    InstallLocation    REG_SZ    C:\\Program Files\\GoXLR Utility',
    ].join('\n'));
    assert.equal(entries.length, 2);
    assert.equal(entries[0].version, '1.8.0');
    assert.equal(entries[1].name, 'GoXLR Utility');
  });

  it('only opens the official download pages', () => {
    assert.equal(downloadUrl('official'), 'https://www.tc-helicon.com/downloads.html');
    assert.equal(downloadUrl('utility'), DOWNLOADS.utility);
    assert.equal(downloadUrl('streamdeck'), 'https://www.elgato.com/us/en/s/downloads');
    assert.equal(downloadUrl('obs'), 'https://obsproject.com/');
    assert.equal(downloadUrl('https://example.com'), '');
  });

  it('does not treat Utility or Pro X as the official GoXLR app', () => {
    const entries = parseUninstallDump([
      'HKEY_CURRENT_USER\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR Utility',
      '    DisplayName    REG_SZ    GoXLR Utility',
      '    DisplayVersion    REG_SZ    1.2.4',
      'HKEY_CURRENT_USER\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR Pro X',
      '    DisplayName    REG_SZ    GoXLR Pro X',
      '    DisplayVersion    REG_SZ    1.0.0',
      'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\GoXLR',
      '    DisplayName    REG_SZ    GoXLR',
      '    DisplayVersion    REG_SZ    1.8.0',
    ].join('\n'));
    assert.equal(officialUninstall(entries.slice(0, 2)), null);
    assert.equal(officialUninstall(entries).version, '1.8.0');
  });
});

describe('v1.0.0 first run and live setup', () => {
  it('opens a clean install with no scan fixture and stays in official mode', async () => {
    const dataDir = tempDir('bare-first-run');
    const { app, win } = await launch(dataDir);
    try {
      await win.waitForFunction(() => Boolean(document.querySelector('#setup-recheck')), null, { timeout: 30000 });
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.controlMode, 'official');
      assert.equal(snap.readOnly, true);
      assert.equal(snap.settings.takeoverConfirmed, false);
    } finally {
      await closeApp(app);
    }
  });

  it('opens the system check on a clean install and stays in official mode', async () => {
    const dataDir = tempDir('first-run');
    const fixture = path.join(dataDir, 'system.json');
    writeFixture(fixture, {});
    const { app, win } = await launch(dataDir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture });
    try {
      await win.waitForFunction(() => Boolean(document.querySelector('#setup-recheck')), null, { timeout: 30000 });
      const text = await win.locator('.setup-list').innerText();
      assert.match(text, /Not found/);
      assert.match(text, /GoXLR Utility/);
      assert.match(text, /OBS Studio/);
      assert.equal(await win.locator('[data-get-it="official"]').count(), 1);
      assert.equal(await win.locator('[data-get-it="utility"]').count(), 1);
      assert.equal(await win.locator('[data-get-it="streamdeck"]').count(), 1);
      assert.equal(await win.locator('[data-get-it="obs"]').count(), 1);
      const snap = await win.evaluate(async () => window.prox.bootstrap());
      assert.equal(snap.controlMode, 'official');
      assert.equal(snap.readOnly, true);
      await win.locator('#setup-continue').click();
      await win.waitForSelector('[data-volume="Mic"]');
      const toggle = win.locator('#control-toggle');
      assert.equal(await toggle.isDisabled(), true);
      assert.equal(await toggle.getAttribute('title'), 'Requires GoXLR Utility');
    } finally {
      await closeApp(app);
    }
  });

  it('notices the official app after it is installed', async () => {
    const dataDir = tempDir('official-later');
    const fixture = path.join(dataDir, 'system.json');
    writeFixture(fixture, { official: { installed: false }, utility: { installed: false } });
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'official',
    }));
    const { app, win } = await launch(dataDir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture });
    try {
      await waitForBox(win, '[data-page="settings"]', 45000);
      await win.locator('[data-page="settings"]').click();
      await waitForBox(win, '#open-setup', 45000);
      await win.locator('#open-setup').click();
      await win.locator('#setup-recheck').waitFor({ state: 'visible', timeout: 45000 });
      assert.match(await win.locator('[data-setup-item="official"]').innerText(), /Not found/);
      writeFixture(fixture, {
        official: { installed: true, version: '1.8.0', running: true },
        utility: { installed: false },
      });
      await win.locator('#setup-recheck').click();
      await win.waitForFunction(() => /Running \(1\.8\.0\)/.test(document.querySelector('[data-setup-item="official"]').innerText), null, { timeout: 20000 });
      assert.equal(await win.locator('[data-get-it="official"]').count(), 0);
    } finally {
      await closeApp(app);
    }
  });

  it('rechecks on its own while System check stays open', async () => {
    const dataDir = tempDir('auto-recheck');
    const fixture = path.join(dataDir, 'system.json');
    writeFixture(fixture, { official: { installed: false }, utility: { installed: false } });
    const { app, win } = await launch(dataDir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture });
    try {
      await win.waitForFunction(() => Boolean(document.querySelector('#setup-recheck')), null, { timeout: 30000 });
      assert.match(await win.locator('[data-setup-item="utility"]').innerText(), /Not found/);
      writeFixture(fixture, {
        official: { installed: true, version: '1.8.0', running: false },
        utility: { installed: true, version: '1.2.4', daemonRunning: false },
      });
      await win.waitForFunction(() => /Installed \(1\.2\.4\)/.test(document.querySelector('[data-setup-item="utility"]').innerText), null, { timeout: 20000 });
      assert.match(await win.locator('[data-setup-item="utility"]').innerText(), /Pro X can start it/);
      assert.equal(await win.locator('[data-get-it="utility"]').count(), 0);
    } finally {
      await closeApp(app);
    }
  });

  it('shows apps that were already installed before Pro X started', async () => {
    const dataDir = tempDir('already-installed');
    const fixture = path.join(dataDir, 'system.json');
    writeFixture(fixture, {
      official: { installed: true, version: '1.8.0', running: true },
      utility: { installed: true, version: '1.2.4', daemonRunning: false },
      streamdeck: { installed: true, version: '6.9', running: false },
      obs: { installed: true, version: '31.0', running: true },
    });
    const { app, win } = await launch(dataDir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture });
    try {
      await win.waitForFunction(() => Boolean(document.querySelector('#setup-recheck')), null, { timeout: 30000 });
      assert.match(await win.locator('[data-setup-item="official"]').innerText(), /Running \(1\.8\.0\)/);
      assert.match(await win.locator('[data-setup-item="utility"]').innerText(), /Installed \(1\.2\.4\)/);
      assert.match(await win.locator('[data-setup-item="utility"]').innerText(), /Pro X can start it/);
      assert.match(await win.locator('[data-setup-item="streamdeck"]').innerText(), /Installed \(6\.9\)/);
      assert.doesNotMatch(await win.locator('[data-setup-item="streamdeck"]').innerText(), /Daemon not running/);
      assert.match(await win.locator('[data-setup-item="obs"]').innerText(), /Running \(31\.0\)/);
      assert.doesNotMatch(await win.locator('[data-setup-item="obs"]').innerText(), /Daemon not running/);
      assert.equal(await win.locator('[data-get-it]').count(), 0);
      await win.locator('#setup-continue').click();
      await win.locator('#control-toggle').waitFor({ state: 'visible', timeout: 20000 });
      assert.equal(await win.locator('#control-toggle').isDisabled(), false);
    } finally {
      await closeApp(app);
    }
  });

  it('unlocks takeover after Utility appears and locks it again after uninstall', async () => {
    const dataDir = tempDir('late-install');
    const fixture = path.join(dataDir, 'system.json');
    writeFixture(fixture, {
      official: { installed: true, version: '1.8.0', running: true },
      utility: { installed: false },
    });
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'official',
    }));
    const { app, win } = await launch(dataDir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture });
    try {
      await win.locator('#control-toggle').waitFor({ state: 'visible', timeout: 20000 });
      assert.equal(await win.locator('#control-toggle').isDisabled(), true);
      writeFixture(fixture, {
        official: { installed: true, version: '1.8.0', running: true },
        utility: { installed: true, version: '1.2.4', daemonRunning: false },
      });
      await win.evaluate(async () => window.prox.systemCheck());
      await win.waitForTimeout(200);
      await win.evaluate(() => window.prox.refresh());
      await win.waitForTimeout(1200);
      const unlocked = await win.evaluate(async () => {
        const snap = await window.prox.bootstrap();
        return { ready: snap.systemCheck.utilityReady, detail: snap.systemCheck.byId.utility.detail };
      });
      assert.equal(unlocked.ready, true);
      assert.match(unlocked.detail, /Pro X can start it/);
      await waitForBox(win, '[data-page="settings"]', 45000);
      await win.locator('[data-page="settings"]').click();
      await waitForBox(win, '#open-setup', 45000);
      await win.locator('#open-setup').click();
      await win.locator('#setup-recheck').click();
      await win.waitForTimeout(200);
      assert.match(await win.locator('[data-setup-item="utility"]').innerText(), /Installed \(1\.2\.4\)/);

      writeFixture(fixture, {
        official: { installed: true, version: '1.8.0', running: true },
        utility: { installed: false },
        obs: { installed: false },
      });
      await win.locator('#setup-recheck').click();
      await win.waitForTimeout(200);
      assert.match(await win.locator('[data-setup-item="utility"]').innerText(), /Not found/);
      await win.locator('#setup-continue').click();
      await win.waitForTimeout(200);
      assert.equal(await win.locator('#control-toggle').getAttribute('title'), 'Requires GoXLR Utility');
    } finally {
      await closeApp(app);
    }
  });
});

describe('v1.0.0 Stream Deck buttons with no external software', () => {
  let app;
  let win;
  let dataDir;

  before(async () => {
    dataDir = tempDir('deck');
    const sampleFiles = seedPad(dataDir, 'A', 'TopLeft', 'intro.wav');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify(proxSettings({ sampleFiles })));
    ({ app, win } = await launch(dataDir));
  });

  after(async () => {
    if (app) await closeApp(app);
  });

  async function clickDeck(index) {
    await win.locator(`[data-deck="${index}"]`).click({ force: true });
    await win.waitForTimeout(250);
  }

  async function mixerState() {
    return win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial];
    });
  }

  it('runs every default key, Auto Detect, and Edit Layout', async () => {
    const before = await mixerState();
    await clickDeck(0);
    assert.notEqual((await mixerState()).fader_status.A.mute_state, before.fader_status.A.mute_state);

    await clickDeck(1);
    assert.notEqual((await mixerState()).cough_button.state, 'Unmuted');

    await clickDeck(2);
    await clickDeck(3);
    await clickDeck(4);
    const muted = await mixerState();
    assert.equal(muted.fader_status.B.mute_state, 'MutedToAll');
    assert.equal(muted.fader_status.C.mute_state, 'MutedToAll');
    assert.equal(muted.fader_status.D.mute_state, 'MutedToAll');

    const bankBefore = (await mixerState()).sampler.active_bank;
    await clickDeck(5);
    assert.notEqual((await mixerState()).sampler.active_bank, bankBefore);
    await win.locator('[data-bank="A"]').click();
    await win.waitForTimeout(200);

    await clickDeck(6);
    const introStarted = Date.now();
    let introLog = '';
    while (Date.now() - introStarted < 8000) {
      introLog = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
      if (/playback A:TopLeft intro\.wav started/.test(introLog)) break;
      await win.waitForTimeout(200);
    }
    assert.match(introLog, /playback A:TopLeft intro\.wav started/);

    await clickDeck(7);
    await win.waitForTimeout(200);
    const stopLog = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
    assert.match(stopLog, /deck sample-stop/);

    await clickDeck(8);
    await win.waitForTimeout(400);
    const recordLog = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
    assert.match(recordLog, /deck record|record start|record unavailable/);
    assert.equal(await win.locator('[data-volume="Mic"]').count(), 1);

    const profileBefore = (await mixerState()).profile_name;
    await clickDeck(9);
    assert.notEqual((await mixerState()).profile_name, profileBefore);

    const systemBefore = (await mixerState()).levels.volumes.System;
    await clickDeck(10);
    assert.notEqual((await mixerState()).levels.volumes.System, systemBefore);

    await clickDeck(11);
    await win.waitForSelector('#global-colour');
    await win.locator('.panel-close').click();
    await win.waitForTimeout(200);

    const fxBefore = (await mixerState()).effects.is_enabled;
    await clickDeck(12);
    assert.notEqual((await mixerState()).effects.is_enabled, fxBefore);

    await clickDeck(13);
    const folderLabel = await win.locator('[data-deck="0"]').getAttribute('title');
    assert.equal(folderLabel, 'Back');
    await clickDeck(0);
    await win.waitForTimeout(200);
    assert.equal(await win.locator('[data-deck="0"]').getAttribute('title'), 'Mic Mute');

    const coughBefore = (await mixerState()).cough_button.state;
    await clickDeck(14);
    assert.notEqual((await mixerState()).cough_button.state, coughBefore);

    await win.locator('#deck-detect').click();
    await win.waitForTimeout(300);
    const detectNotice = await win.evaluate(() => document.getElementById('notice').innerText);
    assert.match(detectNotice, /No Stream Deck found|on-screen deck/i);

    await win.locator('#deck-edit').click({ noWaitAfter: true });
    await win.locator('.deck-editor').waitFor({ state: 'visible', timeout: 15000 });
    assert.match(await win.locator('.deck-editor').innerText(), /Mute toggle/);
    const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
    assert.equal(log.includes('8766'), false);
    assert.equal(/uncaught|unhandled/i.test(log), false);
  });

  it('disables an OBS action until OBS is detected', async () => {
    const dir = tempDir('obs-deck');
    const fixture = path.join(dir, 'system.json');
    writeFixture(fixture, { obs: { installed: false } });
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(proxSettings()));
    fs.writeFileSync(path.join(dir, 'streamdeck.json'), JSON.stringify({
      activeProfile: 'Default',
      profiles: [{
        name: 'Default',
        pages: [{
          name: 'Home',
          keys: [{ label: 'OBS', action: 'obs-record', icon: 'rec' }],
        }],
      }],
    }));
    const launched = await launch(dir, { GOXLR_PROX_SYSTEM_FIXTURE: fixture });
    try {
      const key = launched.win.locator('[data-deck="0"]');
      assert.equal(await key.isDisabled(), true);
      assert.equal(await key.getAttribute('title'), 'Requires OBS');
      writeFixture(fixture, { obs: { installed: true, version: '31.0', running: true } });
      await launched.win.waitForFunction(() => {
        const key = document.querySelector('[data-deck="0"]');
        return key && !key.disabled;
      }, null, { timeout: 20000 });
      assert.equal(await launched.win.locator('[data-deck="0"]').getAttribute('title'), 'OBS');
      writeFixture(fixture, { obs: { installed: false } });
      await launched.win.waitForFunction(() => {
        const key = document.querySelector('[data-deck="0"]');
        return key && key.disabled && key.title === 'Requires OBS';
      }, null, { timeout: 20000 });
    } finally {
      await closeApp(launched.app);
    }
  });
});

describe('v1.0.0 source safety', () => {
  it('does not hardcode a user profile or the old soundboard port', () => {
    const files = ['electron/main.js', 'renderer/app.js', 'src/app/streamdeck-store.js', 'src/app/system-check.js', 'restore/GoXLR-Panic-Restore.cmd', 'assets/native/goxlr-panic-restore.c'];
    for (const file of files) {
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
      assert.equal(text.includes('8766'), false, file);
      assert.equal(text.includes('C:\\\\Users\\\\'), false, file);
    }
    const panic = fs.readFileSync(path.join(ROOT, 'assets/native/goxlr-panic-restore.c'), 'utf8');
    assert.equal(panic.includes('GoXLR-ProX-Portable-v14.exe'), false);
    assert.match(panic, /FindFirstFileW/);
  });
});
