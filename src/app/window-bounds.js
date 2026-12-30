'use strict';

const ASPECT = 16 / 9;

function fitSixteenNine(workArea) {
  const maxW = Math.max(320, Math.round(workArea.width));
  const maxH = Math.max(180, Math.round(workArea.height));
  let width;
  let height;
  if (maxW / maxH > ASPECT) {
    height = maxH;
    width = Math.round(height * ASPECT);
  } else {
    width = maxW;
    height = Math.round(width / ASPECT);
  }
  width = Math.min(width, maxW);
  height = Math.min(height, maxH);
  // Keep the fitted size inside the work area even after 16:9 rounding.
  if (width / height > ASPECT) width = Math.floor(height * ASPECT);
  else height = Math.floor(width / ASPECT);
  width = Math.min(width, maxW);
  height = Math.min(height, maxH);
  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
    width,
    height,
  };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function displayForBounds(bounds, displays) {
  const list = displays && displays.length ? displays : [];
  const hit = list.find((display) => rectsOverlap(bounds, display.workArea || display.bounds));
  return hit || list[0] || null;
}

function clampToWorkArea(bounds, workArea) {
  const width = Math.max(320, Math.min(Math.round(bounds.width), Math.round(workArea.width)));
  const height = Math.max(180, Math.min(Math.round(bounds.height), Math.round(workArea.height)));
  const maxX = workArea.x + workArea.width - width;
  const maxY = workArea.y + workArea.height - height;
  return {
    x: Math.round(Math.min(Math.max(bounds.x, workArea.x), maxX)),
    y: Math.round(Math.min(Math.max(bounds.y, workArea.y), maxY)),
    width,
    height,
  };
}

function launchBounds(saved, primaryWorkArea, displays) {
  const fitted = fitSixteenNine(primaryWorkArea);
  if (!saved || !saved.width || !saved.height) return fitted;
  const display = displayForBounds(saved, displays) || { workArea: primaryWorkArea };
  const area = display.workArea || primaryWorkArea;
  const width = Math.round(saved.width);
  const height = Math.round(saved.height);
  if (width > area.width || height > area.height) {
    return fitSixteenNine(area);
  }
  return clampToWorkArea({
    x: Number.isFinite(saved.x) ? saved.x : fitted.x,
    y: Number.isFinite(saved.y) ? saved.y : fitted.y,
    width,
    height,
  }, area);
}

module.exports = {
  ASPECT,
  fitSixteenNine,
  launchBounds,
  clampToWorkArea,
};
