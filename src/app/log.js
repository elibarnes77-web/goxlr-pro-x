'use strict';

const fs = require('fs');
const path = require('path');
const { dataDir } = require('./store');

const MAX_BYTES = 1024 * 1024;
const KEEP = 3;

function logPath() {
  return path.join(dataDir(), 'logs', 'app.log');
}

function rotateIfNeeded(file) {
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size < MAX_BYTES) return;
    for (let index = KEEP; index >= 1; index -= 1) {
      const from = index === 1 ? file : `${file}.${index - 1}`;
      const to = `${file}.${index}`;
      if (fs.existsSync(to)) fs.unlinkSync(to);
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
  } catch (err) {
    // Logging must not stop the app.
  }
}

function logLine(message) {
  try {
    const file = logPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    rotateIfNeeded(file);
    const line = `${new Date().toISOString()} ${String(message).replace(/\s+/g, ' ').trim()}\n`;
    fs.appendFileSync(file, line);
    return file;
  } catch (err) {
    return '';
  }
}

module.exports = { logPath, logLine, rotateIfNeeded, MAX_BYTES };
