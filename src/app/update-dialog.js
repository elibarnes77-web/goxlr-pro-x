'use strict';

/**
 * The official GoXLR App shows "Update Check Failed" as a small custom window,
 * often with no standard dialog title. The main mixer window is much larger.
 * Size limits include Windows display scaling of a roughly 400x180 dialog.
 */
function windowText(win) {
  return `${win && win.title ? win.title : ''} ${win && win.childText ? win.childText : ''}`;
}

function isNamedUpdatePopup(win) {
  const text = windowText(win);
  return /update check failed/i.test(text) || /status code:\s*404/i.test(text);
}

function isDialogSize(win) {
  const width = Number(win && win.width) || 0;
  const height = Number(win && win.height) || 0;
  return width >= 180 && width <= 980 && height >= 80 && height <= 520;
}

function largestArea(windows) {
  return Math.max(0, ...(windows || []).map((item) => (Number(item.width) || 0) * (Number(item.height) || 0)));
}

function isUpdatePopup(win, windows) {
  if (!win || win.visible === false) return false;
  const named = isNamedUpdatePopup(win);
  if (!named && !isDialogSize(win)) return false;
  const area = (Number(win.width) || 0) * (Number(win.height) || 0);
  const largest = largestArea(windows);
  if (largest > 0 && area >= largest * 0.45 && !named) return false;
  return true;
}

function popupClickPoint(win) {
  const left = Number(win.left) || 0;
  const top = Number(win.top) || 0;
  const width = Number(win.width) || 0;
  const height = Number(win.height) || 0;
  return {
    x: Math.round(left + width / 2),
    y: Math.round(top + height - Math.max(24, height * 0.18)),
  };
}

module.exports = { isUpdatePopup, popupClickPoint, isNamedUpdatePopup, isDialogSize };
