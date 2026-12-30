'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { fitSixteenNine, launchBounds } = require('../src/app/window-bounds');

describe('window launch bounds', () => {
  it('fits a 16:9 window inside a 1440-wide portrait work area and centers it', () => {
    const area = { x: 0, y: 0, width: 1440, height: 2500 };
    const bounds = fitSixteenNine(area);
    assert.equal(bounds.width, 1440);
    assert.equal(bounds.height, 810);
    assert.equal(bounds.x, 0);
    assert.equal(bounds.y, Math.round((2500 - 810) / 2));
    assert.ok(bounds.width <= area.width);
    assert.ok(bounds.height <= area.height);
  });

  it('restores a saved size that still fits, and refits a saved size that is too wide', () => {
    const area = { x: 0, y: 0, width: 1440, height: 2500 };
    const displays = [{ workArea: area, bounds: area }];
    const restored = launchBounds({ x: 40, y: 80, width: 1200, height: 700 }, area, displays);
    assert.deepEqual(restored, { x: 40, y: 80, width: 1200, height: 700 });

    const refit = launchBounds({ x: 0, y: 0, width: 1648, height: 941 }, area, displays);
    assert.equal(refit.width, 1440);
    assert.equal(refit.height, 810);
    assert.ok(refit.x + refit.width <= area.width);
  });

  it('never returns a fitted size larger than the work area', () => {
    const area = { x: 0, y: 29, width: 1951, height: 1191 };
    const bounds = fitSixteenNine(area);
    assert.ok(bounds.width <= area.width);
    assert.ok(bounds.height <= area.height);
    assert.ok(bounds.x >= area.x);
    assert.ok(bounds.y >= area.y);
    assert.ok(bounds.x + bounds.width <= area.x + area.width);
    assert.ok(bounds.y + bounds.height <= area.y + area.height);
    assert.ok(Math.abs(bounds.width / bounds.height - 16 / 9) < 0.01);
  });
});
