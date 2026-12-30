'use strict';

const { spawn } = require('child_process');

function sendHotkey(combo) {
  const text = String(combo || '').trim();
  if (!text) return Promise.resolve({ ok: false, error: 'No hotkey' });
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: true, skipped: true, combo: text });
  }
  const parts = text.split('+').map((part) => part.trim().toLowerCase()).filter(Boolean);
  const key = parts.pop();
  const mods = parts.map((part) => {
    if (part === 'ctrl' || part === 'control') return '^';
    if (part === 'alt') return '%';
    if (part === 'shift') return '+';
    return '';
  }).join('');
  const named = {
    enter: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', space: ' ',
    f1: '{F1}', f2: '{F2}', f3: '{F3}', f4: '{F4}', f5: '{F5}', f6: '{F6}',
    f7: '{F7}', f8: '{F8}', f9: '{F9}', f10: '{F10}', f11: '{F11}', f12: '{F12}',
  };
  const send = `${mods}${named[key] || key}`;
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', [
      '-NoProfile', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${send.replace(/'/g, "''")}')`,
    ], { windowsHide: true });
    child.on('exit', (code) => resolve({ ok: code === 0, combo: text }));
    child.on('error', (err) => resolve({ ok: false, error: err.message }));
  });
}

module.exports = { sendHotkey };
