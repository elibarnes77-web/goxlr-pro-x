'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright');
const { closeApp, launchProx } = require('./helpers');

const ROOT = path.join(__dirname, '..');

describe('v14 neon vector UI', () => {
  it('keeps neon glow on static layers and leaves meter fills unfiltered', () => {
    const css = fs.readFileSync(path.join(ROOT, 'renderer', 'vector.css'), 'utf8');
    const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    const vector = fs.readFileSync(path.join(ROOT, 'renderer', 'vector.js'), 'utf8');
    assert.match(css, /#b14cff|#a855f7|#d946ef/);
    assert.match(css, /#22e5ff/);
    assert.match(css, /\.vx-panel \{[\s\S]*0 0 14px rgba\(34, 229, 255/);
    assert.match(css, /\.vx-nav\.on \{[\s\S]*#d946ef/);
    assert.match(css, /\.vx-meter-segs i\.on \{[\s\S]*box-shadow/);
    assert.match(css, /\.meter-fill \{[\s\S]*opacity: 0/);
    assert.equal(/\.meter-fill[^{]*\{[^}]*filter:/.test(css), false);
    assert.equal(/\.vx-led i[^{]*\{[^}]*filter:/.test(css), false);
    assert.match(app, /paintMeterSegs/);
    assert.match(app, /clipPath/);
    assert.match(vector, /deckFaceHtml/);
    assert.match(vector, /data-route-head|dataset\.routeHead/);
    assert.match(vector, /x \+ \(w - size\) \/ 2/);
  });

  it('centers each routing check under its column header', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goxlr-prox-v14-'));
    fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
      host: '127.0.0.1', port: 1, bannerDismissed: true,
      setupSeen: true,
      controlMode: 'prox',
      takeoverConfirmed: true,
    }));
    const simPath = path.join(dataDir, 'audio-sim.json');
    fs.writeFileSync(simPath, JSON.stringify({
      peaks: { Mic: 0, Music: 0, Chat: 0, Game: 0, System: 0 },
      volumes: {},
      mutes: {},
    }));
    const { app, win } = await launchProx(electron, ROOT, dataDir, { GOXLR_PROX_AUDIO_SIM: simPath });
    try {
      await win.waitForSelector('[data-route-check]', { timeout: 40000 });
      const result = await win.evaluate(() => {
        const heads = [...document.querySelectorAll('[data-route-head]')].map((el) => {
          const box = el.getBoundingClientRect();
          return { id: el.dataset.routeHead, cx: box.left + box.width / 2 };
        });
        const checks = [...document.querySelectorAll('[data-route-check]')].map((el) => {
          const box = el.getBoundingClientRect();
          const input = el.dataset.routeCheck.split(':')[0];
          return { input, cx: box.left + box.width / 2 };
        });
        const faces = [...document.querySelectorAll('[data-deck-face]')].map((el) => ({
          svg: Boolean(el.querySelector('svg')),
          label: (el.querySelector('span') || {}).textContent || '',
        }));
        const rest = [...document.querySelectorAll('.vx-meter-segs i')].every((el) => !el.classList.contains('on'));
        return { heads, checks, faces, rest };
      });
      assert.equal(result.heads.length, 6);
      assert.ok(result.checks.length >= 6);
      result.checks.forEach((check) => {
        const head = result.heads.find((item) => item.id === check.input);
        assert.ok(head, `missing header for ${check.input}`);
        assert.ok(Math.abs(head.cx - check.cx) <= 1.5, `${check.input} check ${check.cx} vs header ${head.cx}`);
      });
      assert.equal(result.faces.length, 15);
      assert.ok(result.faces.every((face) => face.svg && face.label));
      assert.equal(result.rest, true);

      await win.waitForSelector('[data-meter-segs="Mic"]', { timeout: 20000 });
      const lit = await win.evaluate(() => {
        window.__proxShowMeters({ Mic: 0.92, Music: 0.7, Chat: 0.45, Game: 0.3, System: 0.2 });
        const mic = [...document.querySelector('[data-meter-segs="Mic"]').children];
        return {
          on: mic.filter((el) => el.classList.contains('on')).length,
          hot: mic.some((el) => el.classList.contains('hot')),
          green: mic[0].classList.contains('on') && !mic[0].classList.contains('hot'),
        };
      });
      assert.ok(lit.on >= 8, `mic lit segments ${lit.on}`);
      assert.equal(lit.hot, true);
      assert.equal(lit.green, true);
    } finally {
      await closeApp(app);
    }
  });
});
