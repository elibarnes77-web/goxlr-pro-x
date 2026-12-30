'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { writeToneWav, seedPad, closeApp, waitForBoot, waitForBox, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');

function tempDir(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
  return dir;
}

async function launch(dataDir, extraEnv = {}) {
  return launchProx(electron, ROOT, dataDir, extraEnv);
}

async function dragFader(win, channel, fromRatio, toRatio) {
  const box = await waitForBox(win, `[data-volume="${channel}"]`);
  assert.ok(box && box.height > 20, `${channel} fader hit area is too small`);
  const x = box.x + box.width / 2;
  await win.mouse.move(x, box.y + box.height * fromRatio);
  await win.mouse.down();
  await win.mouse.move(x, box.y + box.height * toRatio, { steps: 16 });
  const during = await win.evaluate((ch) => {
    const mixer = window; // placeholder to keep evaluate signature stable
    void mixer;
    const cap = document.querySelector(`[data-cap="${ch}"]`);
    return cap ? cap.getBoundingClientRect().top : null;
  }, channel);
  await win.mouse.up();
  await win.waitForTimeout(800);
  return during;
}

describe('GoXLR Pro X demo interactions', () => {
  let app;
  let win;
  let dataDir;

  before(async () => {
    dataDir = tempDir('demo');
    const sampleFiles = {
      ...seedPad(dataDir, 'A', 'TopLeft', 'pad-a.wav'),
      ...seedPad(dataDir, 'B', 'TopLeft', 'pad-b.wav'),
    };
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: 1,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
      sampleFiles,
    }));
    ({ app, win } = await launch(dataDir));
  });

  after(async () => {
    if (app) await closeApp(app);
  });

  it('drags a Home fader, updates the cap, and keeps the new volume', async () => {
    const before = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      const serial = snap.serial;
      return snap.status.mixers[serial].levels.volumes.Mic;
    });
    let capBefore = await waitForBox(win, '[data-cap="Mic"]');
    const stableStarted = Date.now();
    while (Date.now() - stableStarted < 3000) {
      await win.waitForTimeout(50);
      const next = await waitForBox(win, '[data-cap="Mic"]');
      if (Math.abs(next.y - capBefore.y) < 1) {
        capBefore = next;
        break;
      }
      capBefore = next;
    }
    await dragFader(win, 'Mic', 0.15, 0.72);
    const settleStarted = Date.now();
    let after = before;
    let capAfter = capBefore;
    while (Date.now() - settleStarted < 4000) {
      after = await win.evaluate(async () => {
        const snap = await window.prox.refresh();
        return snap.status.mixers[snap.serial].levels.volumes.Mic;
      });
      capAfter = await waitForBox(win, '[data-cap="Mic"]');
      if (after < before - 20 && capAfter.y > capBefore.y + 20) break;
      await win.waitForTimeout(50);
    }
    assert.ok(after < before - 20, `Mic volume should drop, before ${before} after ${after}`);
    assert.ok(capAfter.y > capBefore.y + 20, 'Mic cap should move down with the drag');
  });

  it('changes a fader with the scroll wheel', async () => {
    const before = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.Music;
    });
    const box = await waitForBox(win, '[data-volume="Music"]');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await win.mouse.wheel(0, -120);
    await win.waitForTimeout(300);
    const after = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.Music;
    });
    assert.ok(after > before, `wheel up should raise Music, before ${before} after ${after}`);
  });

  it('mutes a channel, shows the muted state, and silences its meter', async () => {
    await win.locator('.hit[title="Mute Chat"]').click();
    await win.waitForTimeout(300);
    const muted = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      const mixer = snap.status.mixers[snap.serial];
      const meter = document.querySelector('[data-meter="Chat"]');
      return {
        mute: mixer.fader_status.B.mute_state,
        mark: Boolean(document.querySelector('[data-muted="Chat"]')),
        level: meter && meter.dataset.level,
      };
    });
    assert.equal(muted.mute, 'MutedToAll');
    assert.equal(muted.mark, true);
    assert.equal(Number(muted.level), 0);
  });

  it('toggles cough mute', async () => {
    await win.locator('[data-cough="1"]').click();
    await win.waitForTimeout(250);
    const state = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return {
        cough: snap.status.mixers[snap.serial].cough_button.state,
        mark: Boolean(document.querySelector('[data-cough-on]')),
      };
    });
    assert.equal(state.cough, 'MutedToAll');
    assert.equal(state.mark, true);
  });

  it('plays a preloaded pad sound and Clear stops it', async () => {
    await win.locator('[data-sample="A:TopLeft"]').click();
    await win.waitForFunction(() => {
      const audio = window.__proxAudio();
      return audio.playing['A:TopLeft'] === true && audio.keys.includes('A:TopLeft');
    }, null, { timeout: 30000 });
    const playing = await win.evaluate(() => window.__proxAudio());
    assert.equal(playing.playing['A:TopLeft'], true);
    assert.ok(playing.keys.includes('A:TopLeft'), 'Intro pad audio should be playing');
    assert.equal(playing.urls['A:TopLeft'], 'prox-sample://sample/A/TopLeft');
    await win.waitForFunction(() => {
      const el = document.querySelector('[data-playing="A:TopLeft"]');
      if (!el) return false;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return /rgba?\(46,\s*240,\s*255/.test(style.backgroundColor) && box.width > 20 && box.height > 16;
    }, null, { timeout: 15000 });
    const log = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
    assert.match(log, /playback A:TopLeft pad-a\.wav started/);
    await win.locator('[data-clear="1"]').click();
    await win.waitForTimeout(200);
    const stopped = await win.evaluate(() => window.__proxAudio());
    assert.equal(stopped.playing['A:TopLeft'], false);
    assert.equal(stopped.keys.length, 0);
    const media = await win.evaluate(() => ({
      metadata: navigator.mediaSession ? navigator.mediaSession.metadata : null,
      playbackState: navigator.mediaSession ? navigator.mediaSession.playbackState : 'none',
    }));
    assert.equal(media.metadata, null);
    assert.equal(media.playbackState, 'none');
  });

  it('plays a bank B pad and replaces a pad sound inside the app folder', async () => {
    if (await win.locator('[data-clear-lit="1"]').count()) {
      await win.locator('[data-clear="1"]').click();
      await win.waitForTimeout(150);
    }
    await win.locator('[data-bank="B"]').click();
    await win.waitForTimeout(250);
    await win.locator('[data-sample="B:TopLeft"]').click();
    await win.waitForFunction(() => {
      const audio = window.__proxAudio();
      return audio.playing['B:TopLeft'] === true || (audio.keys || []).includes('B:TopLeft');
    }, null, { timeout: 5000 }).catch(() => {});
    const playing = await win.evaluate(() => window.__proxAudio());
    const playLog = fs.readFileSync(path.join(dataDir, 'logs', 'app.log'), 'utf8');
    assert.ok(playing.keys.includes('B:TopLeft') || /playback B:TopLeft pad-b\.wav started/.test(playLog), playLog.slice(-400));
    await win.locator('[data-clear="1"]').click();

    const source = path.join(dataDir, 'replacement.wav');
    writeToneWav(source);
    const assigned = await win.evaluate(async (filePath) => {
      return window.prox.assignSample('B', 'TopLeft', filePath);
    }, source);
    assert.equal(assigned.ok, true);
    assert.ok(assigned.dest.startsWith(path.join(dataDir, 'samples')));
    assert.equal(fs.existsSync(assigned.dest), true);
    assert.equal(assigned.dest.includes(`${path.sep}Documents${path.sep}GoXLR`), false);
  });

  it('drags a Mixer tab fader', async () => {
    await win.locator('[data-page="mixer"]').click();
    await win.waitForSelector('.mixer-track[data-volume="Game"]');
    const before = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.Game;
    });
    const box = await waitForBox(win, '.mixer-track[data-volume="Game"]');
    await win.mouse.move(box.x + box.width / 2, box.y + box.height * 0.2);
    await win.mouse.down();
    await win.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8, { steps: 12 });
    await win.mouse.up();
    await win.waitForTimeout(350);
    const after = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.Game;
    });
    assert.ok(after < before - 15, `Mixer Game fader should drop, before ${before} after ${after}`);
  });
});

describe('GoXLR Pro X connected interactions', () => {
  let mock;
  let app;
  let win;
  let dataDir;

  before(async () => {
    mock = createMockUtility({ deviceType: 'Full' });
    const addr = await mock.listen(0);
    dataDir = tempDir('live');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    ({ app, win } = await launch(dataDir));
    await win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
    const live = await win.evaluate(async () => (await window.prox.bootstrap()).live);
    assert.equal(live, true);
  });

  after(async () => {
    if (app) await closeApp(app);
    if (mock) await mock.close();
  });

  it('sends SetVolume when a fader is dragged while connected', async () => {
    await dragFader(win, 'Mic', 0.2, 0.65);
    const sent = mock.state.commands.find((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume);
    assert.ok(sent, 'expected a SetVolume command');
    assert.equal(sent.Command[1].SetVolume[0], 'Mic');
  });

  it('sends SetFaderMuteState when mute is clicked while connected', async () => {
    await win.locator('.hit[title="Mute Mic"]').click();
    await win.waitForTimeout(900);
    const sent = mock.state.commands.find((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetFaderMuteState);
    assert.ok(sent, 'expected a SetFaderMuteState command');
    assert.deepEqual(sent.Command[1].SetFaderMuteState, ['A', 'MutedToAll']);
  });
});

describe('GoXLR Pro X volume hold against motorized read-back', () => {
  let mock;
  let app;
  let win;
  let dataDir;

  before(async () => {
    mock = createMockUtility({ deviceType: 'Full', serial: 'QUANT-UI', quantize: true });
    const addr = await mock.listen(0);
    dataDir = tempDir('quant');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    ({ app, win } = await launch(dataDir));
    await win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
    const live = await win.evaluate(async () => (await window.prox.bootstrap()).live);
    assert.equal(live, true);
  });

  after(async () => {
    if (app) await closeApp(app);
    if (mock) await mock.close();
  });

  it('keeps the commanded 0-255 value when the Utility echoes a nearby settle', async () => {
    const first = await win.evaluate(async () => {
      const snap = await window.prox.bootstrap();
      const result = await window.prox.command({
        serial: snap.serial,
        command: { SetVolume: ['System', 126] },
        demo: false,
      });
      return result.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(first, 126);
    assert.equal(mock.state.status.mixers['QUANT-UI'].levels.volumes.System, 128);

    const second = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      const cached = snap.status.mixers[snap.serial].levels.volumes.System;
      const result = await window.prox.command({
        serial: snap.serial,
        command: { SetVolume: ['System', 126] },
        demo: false,
      });
      return {
        cached,
        shown: result.status.mixers[snap.serial].levels.volumes.System,
      };
    });
    assert.equal(second.cached, 126);
    assert.equal(second.shown, 126);
    const sets = mock.state.commands.filter((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume);
    assert.equal(sets.length, 2);
    assert.deepEqual(sets[1].Command[1].SetVolume, ['System', 126]);

    const nudged = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      const result = await window.prox.command({
        serial: snap.serial,
        command: { SetVolume: ['System', 121] },
        demo: false,
      });
      return result.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(nudged, 121);
    assert.equal(mock.state.status.mixers['QUANT-UI'].levels.volumes.System, 118);
  });

  it('does not let an echoed settle move the fader after the user sets 126', async () => {
    await win.evaluate(() => window.__proxSetChannelVolume('System', 126));
    await win.waitForTimeout(500);
    const first = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(first, 126);

    await win.evaluate(() => window.__proxSetChannelVolume('System', 126));
    await win.waitForTimeout(500);
    const sets = mock.state.commands.filter((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume && cmd.Command[1].SetVolume[0] === 'System');
    assert.ok(sets.length >= 2, 'expected the repeated System set to be sent');
    assert.deepEqual(sets.at(-1).Command[1].SetVolume, ['System', 126]);
    const second = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(second, 126);
  });

  it('reads back the quantized System volume after unmute', async () => {
    mock.state.status.mixers['QUANT-UI'].levels.volumes.System = 126;
    await win.waitForTimeout(2200);
    const before = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(before, 126);
    await win.locator('.hit[title="Mute System"]').click();
    await win.waitForTimeout(500);
    await win.locator('.hit[title="Mute System"]').click();
    await win.waitForTimeout(700);
    const restored = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(restored, 126);
    await win.evaluate(() => window.__proxSetChannelVolume('System', 126));
    await win.waitForTimeout(500);
    const sets = mock.state.commands.filter((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume && cmd.Command[1].SetVolume[0] === 'System');
    assert.deepEqual(sets.at(-1).Command[1].SetVolume, ['System', 126]);
    const after = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return snap.status.mixers[snap.serial].levels.volumes.System;
    });
    assert.equal(after, 126);
  });
});

describe('GoXLR Pro X live profile names', () => {
  it('lists the Utility profile names on Home and loads the clicked one', async () => {
    const mock = createMockUtility({ deviceType: 'Full', serial: 'PROF-UI' });
    mock.state.status.files.profiles = ['Broadcast', 'Night Shift', 'Podcast'];
    mock.state.status.mixers['PROF-UI'].profile_name = 'Night Shift';
    const addr = await mock.listen(0);
    const dataDir = tempDir('profiles');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launch(dataDir);
    try {
      await win.waitForFunction(() => document.querySelectorAll('[data-profile-name]').length === 3, null, { timeout: 45000 });
      const shown = await win.evaluate(() => [...document.querySelectorAll('[data-profile-name]')].map((el) => el.dataset.profileName));
      assert.deepEqual(shown, ['Broadcast', 'Night Shift', 'Podcast']);
      const icons = await win.evaluate(() => [...document.querySelectorAll('[data-profile-icon]')].map((el) => el.dataset.profileIcon));
      assert.equal(icons.length, 3);
      await win.waitForFunction(() => {
        const icon = document.querySelector('[data-profile-name="Broadcast"] .ico');
        const name = document.querySelector('[data-profile-name="Broadcast"]');
        if (!icon || !name) return false;
        const iconBox = icon.getBoundingClientRect();
        const nameBox = name.getBoundingClientRect();
        return iconBox.width > 8 && iconBox.height > 8 && iconBox.right <= nameBox.right + 1;
      }, null, { timeout: 5000 });
      await win.locator('.hit[data-profile="Broadcast"]').click();
      const loadStarted = Date.now();
      let loaded = null;
      while (Date.now() - loadStarted < 5000) {
        loaded = mock.state.commands.find((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].LoadProfile);
        if (loaded) break;
        await win.waitForTimeout(50);
      }
      assert.ok(loaded, 'LoadProfile was not sent');
      assert.deepEqual(loaded.Command[1].LoadProfile, ['Broadcast', false]);
      const active = await win.evaluate(() => document.querySelector('.profile-live.on') && document.querySelector('.profile-live.on').dataset.profileName);
      assert.equal(active, 'Broadcast');
    } finally {
      await closeApp(app);
      await mock.close();
    }
  });
});

describe('GoXLR Pro X vector skin', () => {
  it('draws the Home screen without raster skin images', async () => {
    const dataDir = tempDir('vector');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const { app, win } = await launch(dataDir);
    try {
      const result = await win.evaluate(() => {
        const skin = document.getElementById('skin');
        const stage = document.getElementById('stage');
        return {
          vector: skin.dataset.vector,
          images: [...document.images].map((img) => img.getAttribute('src') || ''),
          text: document.body.textContent,
          zoom: stage.style.zoom,
          transform: stage.style.transform,
          font: getComputedStyle(document.body).fontFamily,
        };
      });
      assert.equal(result.vector, '1');
      assert.deepEqual(result.images, []);
      assert.match(result.text, /GOXLR/);
      assert.match(result.text, /UNIFIED CONTROL SUITE v1.0.5/);
      assert.match(result.text, /Live Levels/);
      assert.equal(result.transform, 'none');
      assert.ok(Number(result.zoom) > 0);
      assert.match(result.font, /Inter/);
    } finally {
      await closeApp(app);
    }
  });
});
