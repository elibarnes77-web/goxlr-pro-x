'use strict';

const { execFile } = require('child_process');

function elgatoSoftwareRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq StreamDeck.exe', '/NH'], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve(false);
      resolve(/StreamDeck\.exe/i.test(String(stdout)));
    });
  });
}

/**
 * Optional physical Stream Deck. The native HID package is loaded only when it
 * is installed. If the Elgato software is running, Pro X leaves the device alone
 * and uses the on-screen deck.
 */
async function openPhysicalDeck(options = {}) {
  const log = options.log || (() => {});
  if (await elgatoSoftwareRunning()) {
    log('stream deck hid skipped: Elgato software is running');
    return null;
  }
  let hid;
  try {
    hid = require('@elgato-stream-deck/node');
  } catch (err) {
    log('stream deck hid unavailable');
    return null;
  }
  try {
    const devices = await hid.listStreamDecks();
    if (!devices.length) {
      log('stream deck hid: no device');
      return null;
    }
    const deck = await hid.openStreamDeck(devices[0].path);
    log(`stream deck hid opened ${devices[0].model || 'device'}`);
    return deck;
  } catch (err) {
    log(`stream deck hid failed ${err.message}`);
    return null;
  }
}

module.exports = { openPhysicalDeck, elgatoSoftwareRunning };
