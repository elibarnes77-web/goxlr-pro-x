'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { closeApp, waitForBox, launchProx } = require('./helpers');
const {
  wheelDirection,
  utilityEffectPercent,
  nextKnobValue,
} = require('../renderer/knob-wheel');

const ROOT = path.join(__dirname, '..');
const SPECS = {
  reverb: { min: 0, max: 100, home: 42 },
  echo: { min: 0, max: 100, home: 28 },
  pitch: { min: -12, max: 12, home: 0 },
  gender: { min: -12, max: 12, home: 0 },
};

function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `goxlr-prox-${name}-`));
}

describe('v1.0.3 knob wheel steps', () => {
  it('treats wheel up as a raise and wheel down as a lower', () => {
    assert.equal(wheelDirection(-120), 1);
    assert.equal(wheelDirection(120), -1);
    assert.equal(wheelDirection(0), 0);
  });

  it('moves Reverb and Echo to the next Utility knob in both directions', () => {
    // A displayed 41 is knob 10. Writing 42 truncates back to knob 10, so the
    // displayed value stays 41. Writing the next knob's percent reads back higher.
    assert.equal(utilityEffectPercent(42), 41);
    assert.equal(utilityEffectPercent(46), 45);
    for (const key of ['reverb', 'echo']) {
      const up = nextKnobValue(key, 41, 1, SPECS[key]);
      const down = nextKnobValue(key, 41, -1, SPECS[key]);
      assert.ok(utilityEffectPercent(up) > 41, `${key} wheel up stayed at ${utilityEffectPercent(up)}`);
      assert.ok(utilityEffectPercent(down) < 41, `${key} wheel down stayed at ${utilityEffectPercent(down)}`);
      assert.equal(nextKnobValue(key, 100, 1, SPECS[key]), 100);
      assert.equal(nextKnobValue(key, 0, -1, SPECS[key]), 0);
    }
  });

  it('moves Pitch and Gender by one step and clamps to range', () => {
    for (const key of ['pitch', 'gender']) {
      assert.equal(nextKnobValue(key, 0, 1, SPECS[key]), 1);
      assert.equal(nextKnobValue(key, 0, -1, SPECS[key]), -1);
      assert.equal(nextKnobValue(key, 12, 1, SPECS[key]), 12);
      assert.equal(nextKnobValue(key, -12, -1, SPECS[key]), -12);
    }
  });
});

describe('v1.0.3 uninstall and Bank key', () => {
  it('asks for a reboot only after a leftover file is scheduled', () => {
    const nsh = fs.readFileSync(path.join(ROOT, 'build', 'installer.nsh'), 'utf8');
    const uninstall = nsh.slice(nsh.indexOf('!macro customUnInstall'));
    assert.match(uninstall, /SetOutPath \$TEMP/);
    assert.match(uninstall, /SetRebootFlag false/);
    assert.match(uninstall, /\$proxRebootNeeded == "1"/);
    assert.match(uninstall, /SetRebootFlag true/);
    const scheduleAt = uninstall.indexOf('un.proxScheduleTree');
    const flagAt = uninstall.indexOf('SetRebootFlag true');
    assert.ok(scheduleAt >= 0 && flagAt > scheduleAt);
    assert.match(nsh, /Delete \/REBOOTOK "\$R0"/);
    assert.match(nsh, /!ifdef BUILD_UNINSTALLER\r?\nVar proxRebootNeeded/);
    assert.equal(uninstall.includes('Delete /REBOOTOK "$INSTDIR\\resources\\app.asar"'), false);
  });

  it('shows the same Bank notice from the Stream Deck key as the Home bank buttons', () => {
    const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    const bankNext = app.slice(app.indexOf("btn.action === 'bank-next'"), app.indexOf("btn.action === 'profile'"));
    assert.match(bankNext, /SetActiveSamplerBank/);
    assert.match(bankNext, /Bank \$\{next\} selected\./);
    assert.match(app, /Bank \$\{t\.dataset\.bank\} selected\./);
  });
});

describe('v1.0.3 wheel and Bank key in the window', () => {
  let mock;
  let app;
  let win;
  let dataDir;

  before(async () => {
    mock = createMockUtility({ deviceType: 'Full', serial: 'KNOB-103', quantizeEffects: true });
    const addr = await mock.listen(0);
    dataDir = tempDir('v103');
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1',
      port: addr.port,
      bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    ({ app, win } = await launchProx(electron, ROOT, dataDir));
    await win.waitForFunction(async () => (await window.prox.bootstrap()).live === true, null, { timeout: 45000 });
  });

  after(async () => {
    if (app) await closeApp(app);
    if (mock) await mock.close();
  });

  async function knobAmount(key) {
    return win.evaluate(async (name) => {
      const snap = await window.prox.refresh();
      const fx = snap.status.mixers[snap.serial].effects.current;
      return fx[name].amount;
    }, key);
  }

  async function wheelKnob(key, deltaY) {
    const box = await waitForBox(win, `[data-knob="${key}"]`);
    await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await win.mouse.wheel(0, deltaY);
    await win.waitForTimeout(250);
  }

  async function setKnob(key, value) {
    const command = {
      reverb: { SetReverbAmount: value },
      echo: { SetEchoAmount: value },
      pitch: { SetPitchAmount: value },
      gender: { SetGenderAmount: value },
    }[key];
    await win.evaluate(async (payload) => {
      const snap = await window.prox.bootstrap();
      await window.prox.command({ serial: snap.serial, command: payload, demo: false });
    }, command);
    await win.waitForTimeout(150);
  }

  it('raises and lowers every effect knob, including Reverb and Echo', async () => {
    for (const key of ['reverb', 'echo', 'pitch', 'gender']) {
      await setKnob(key, key === 'pitch' || key === 'gender' ? 0 : 41);
      const before = await knobAmount(key);
      await wheelKnob(key, -120);
      const up = await knobAmount(key);
      assert.ok(up > before, `${key} wheel up should raise, before ${before} after ${up}`);
      await wheelKnob(key, 120);
      const down = await knobAmount(key);
      assert.ok(down < up, `${key} wheel down should lower, before ${up} after ${down}`);
    }
  });

  it('clamps every effect knob at the ends of its range', async () => {
    for (const key of ['reverb', 'echo', 'pitch', 'gender']) {
      await setKnob(key, SPECS[key].max);
      await wheelKnob(key, -120);
      assert.equal(await knobAmount(key), key === 'reverb' || key === 'echo' ? utilityEffectPercent(SPECS[key].max) : SPECS[key].max);
      await setKnob(key, SPECS[key].min);
      await wheelKnob(key, 120);
      assert.equal(await knobAmount(key), SPECS[key].min);
    }
  });

  it('switches the Stream Deck Bank key, highlights the bank, and shows the notice', async () => {
    await win.locator('[data-bank="A"]').click();
    await win.waitForTimeout(200);
    await win.locator('[data-deck="5"]').click({ force: true });
    await win.waitForFunction(() => {
      const notice = document.getElementById('notice');
      return notice && /Bank B selected\./.test(notice.textContent || '');
    }, null, { timeout: 10000 });
    const view = await win.evaluate(async () => {
      const snap = await window.prox.refresh();
      return {
        bank: snap.status.mixers[snap.serial].sampler.active_bank,
        notice: document.getElementById('notice').textContent,
        on: document.querySelector('[data-bank-art="B"]').classList.contains('on'),
      };
    });
    assert.equal(view.bank, 'B');
    assert.match(view.notice, /Bank B selected\./);
    assert.equal(view.on, true);
  });
});
