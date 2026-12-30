'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CHANNELS = ['Mic', 'Music', 'Chat', 'Game', 'System'];

function brightPixels(file) {
  const script = `
from PIL import Image
im = Image.open(${JSON.stringify(file)}).convert('RGBA')
count = 0
for y in range(im.size[1]):
    for x in range(im.size[0]):
        r, g, b, a = im.getpixel((x, y))
        if a > 20 and max(r, g, b) >= 140 and max(r, g, b) - min(r, g, b) >= 40:
            count += 1
print(count)
`;
  const result = spawnSync('python3', ['-c', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return Number(result.stdout.trim());
}

describe('v12 meter covers and takeover speed', () => {
  it('keeps every off cover free of bright saturated pixels', () => {
    for (const channel of CHANNELS) {
      const file = path.join(ROOT, 'renderer', 'skin', `meter-${channel}-off.png`);
      assert.equal(brightPixels(file), 0, `${channel} off cover still has lit pixels`);
    }
  });

  it('fills each live meter as a solid green, yellow, and red column', () => {
    const renderer = fs.readFileSync(path.join(ROOT, 'renderer', 'app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'renderer', 'styles.css'), 'utf8');
    assert.match(renderer, /meter-fill/);
    assert.match(renderer, /clipPath/);
    assert.match(css, /linear-gradient\(to top/);
    assert.match(css, /#12e04a/);
    assert.match(css, /#f0dc18/);
    assert.match(css, /#ff2a12/);
  });

  it('force-closes the official app and keeps polling a running daemon', () => {
    const control = fs.readFileSync(path.join(ROOT, 'src', 'app', 'control.js'), 'utf8');
    const main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'), 'utf8');
    const helper = fs.readFileSync(path.join(ROOT, 'assets', 'native', 'goxlr-wait-exit.c'), 'utf8');
    assert.match(control, /official app force-closing GoXLR App\.exe/);
    assert.match(control, /waitForImageExit\(OFFICIAL_IMAGE, 2000, spawn\)/);
    assert.equal(control.includes('Date.now() - started >= 1500'), false);
    assert.equal(control.includes("taskkill', ['/IM', 'GoXLRAudioCplApp"), false);
    assert.match(main, /starts < 3/);
    assert.match(main, /daemonIsRunning\(\)/);
    assert.match(main, /sawProcess/);
    assert.match(main, /readMixer/);
    assert.match(main, /takeover phases/);
    assert.equal(main.includes('waitForPort(host, port, 900, 50)'), false);
    assert.match(helper, /WaitForSingleObject/);
    assert.match(helper, /spawn_daemon/);
    assert.match(helper, /GoXLR App\.exe/);
  });
});
