'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

describe('v13 vector UI', () => {
  it('ships a local font and draws meters without raster covers', () => {
    const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    const vector = fs.readFileSync(path.join(ROOT, 'renderer', 'vector.js'), 'utf8');
    assert.equal(html.includes('skin/home.png'), false);
    assert.match(html, /vector\.js/);
    assert.match(app, /stage\.style\.zoom/);
    assert.equal(app.includes('skin/home-2x.png'), false);
    assert.match(vector, /Live Levels/);
    assert.ok(fs.existsSync(path.join(ROOT, 'renderer', 'fonts', 'Inter-Regular.ttf')));
    assert.ok(fs.existsSync(path.join(ROOT, 'renderer', 'fonts', 'OFL.txt')));
  });

  it('fills the window under a slim title bar', () => {
    const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'renderer', 'styles.css'), 'utf8');
    const app = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    const { fitLayout } = require('../renderer/layout-fit');
    assert.match(html, /class="titlebar"/);
    assert.match(css, /\.titlebar \{[\s\S]*height: 30px/);
    assert.match(app, /TITLEBAR_PX = 30/);
    assert.match(app, /stage\.style\.left = '0px'/);
    const base = {
      width: 1672,
      height: 941,
      nav: { home: [430, 8, 140, 74] },
      device: [318, 108, 930, 500],
      profiles: [['Default', 24, 200, 278, 48]],
      profileAdd: [214, 146, 38, 34],
      profileExport: [256, 146, 46, 34],
      channels: { Mic: [389, 201, 57, 46] },
      mutes: { Mic: [388, 514, 58, 52] },
      faders: { Mic: { cap: [400, 272, 39, 56], track: [395, 256, 44, 248], leds: [[387, 256, 13, 246]] } },
      knobs: { reverb: { cx: 899, cy: 231, r: 42 } },
      presets: { Preset1: [768, 190, 70, 36] },
      fx: { fx: [1100, 340, 120, 32] },
      banks: { A: [762, 442, 90, 54] },
      pads: { TopLeft: [868, 438, 68, 48] },
      padArt: { TopLeft: [868, 438, 78, 58] },
      clear: [938, 488, 84, 42],
      cough: [1116, 444, 104, 112],
      deckToggle: [1586, 146, 50, 32],
      deckToggleArt: [1588, 148, 46, 28],
      deckModel: [1294, 194, 338, 44],
      deckKeys: [[1314, 292, 54, 52]],
      deckDetect: [1298, 534, 168, 48],
      deckEdit: [1476, 534, 166, 48],
      proc: { gate: [800, 698, 340, 40] },
      toggles: { gate: [1076, 704, 54, 26] },
      meters: { Mic: [1226, 712, 53, 127] },
      routeCols: [['Microphone', 244, 92]],
      routeRows: [['Headphones', 749, 28]],
      window: { close: [1626, 10, 42, 40] },
    };
    const wide = fitLayout(base, 1672, 941);
    assert.equal(wide.stacked, false);
    assert.ok(wide.panels.levels[1] + wide.panels.levels[3] >= 930);
    assert.ok(wide.panels.profiles[0] <= 8, `profiles left ${wide.panels.profiles[0]}`);
    const tall = fitLayout(base, 1672, 3200);
    assert.equal(tall.stacked, true);
    assert.ok(tall.panels.levels[1] + tall.panels.levels[3] >= 3190);
    assert.ok(tall.device[2] > 1600);
  });
});
