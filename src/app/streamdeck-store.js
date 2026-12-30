'use strict';

const fs = require('fs');
const path = require('path');
const { dataDir, ensureDir } = require('./store');

function deckPath() {
  return path.join(dataDir(), 'streamdeck.json');
}

function defaultKey(label, action, extra) {
  return { label, action, icon: extra && extra.icon ? extra.icon : 'dot', ...extra };
}

function defaultProfile() {
  return {
    name: 'Default',
    pages: [
      {
        name: 'Home',
        keys: [
          defaultKey('Mic Mute', 'toggle-mute', { channel: 'Mic', icon: 'mic' }),
          defaultKey('Cough', 'cough', { icon: 'mute' }),
          defaultKey('Chat', 'toggle-mute', { channel: 'Chat', icon: 'chat' }),
          defaultKey('Music', 'toggle-mute', { channel: 'Music', icon: 'music' }),
          defaultKey('Game', 'toggle-mute', { channel: 'Game', icon: 'game' }),
          defaultKey('Bank', 'bank-next', { icon: 'layers' }),
          defaultKey('Intro', 'sample', { bank: 'A', pad: 'TopLeft', icon: 'play' }),
          defaultKey('Stop', 'sample-stop', { icon: 'stop' }),
          defaultKey('Record', 'record', { bank: 'A', pad: 'TopRight', icon: 'rec' }),
          defaultKey('Profile', 'profile-step', { dir: 1, icon: 'user' }),
          defaultKey('System', 'toggle-mute', { channel: 'System', icon: 'sys' }),
          defaultKey('Lights', 'page', { page: 'lighting', icon: 'sun' }),
          defaultKey('FX', 'toggle-fx', { which: 'fx', icon: 'fx' }),
          defaultKey('Folder', 'folder', { page: 1, icon: 'folder' }),
          defaultKey('Multi', 'multi', { icon: 'multi', steps: [{ action: 'cough' }, { action: 'sample-stop' }] }),
        ],
      },
      {
        name: 'More',
        keys: [
          defaultKey('Back', 'back', { icon: 'back' }),
          defaultKey('Route', 'routing', { input: 'Music', output: 'Headphones', icon: 'route' }),
          defaultKey('Hotkey', 'hotkey', { keys: 'ctrl+shift+m', icon: 'key' }),
          defaultKey('Open', 'open', { target: 'https://www.tc-helicon.com', icon: 'link' }),
          defaultKey('Assign', 'fader-assign', { fader: 'A', channel: 'Mic', icon: 'fader' }),
        ],
      },
    ],
  };
}

function loadDeck() {
  ensureDir(dataDir());
  try {
    const raw = JSON.parse(fs.readFileSync(deckPath(), 'utf8'));
    if (raw && Array.isArray(raw.profiles) && raw.profiles.length) return raw;
  } catch (err) {
    /* first run */
  }
  const fresh = { activeProfile: 'Default', profiles: [defaultProfile()] };
  saveDeck(fresh);
  return fresh;
}

function saveDeck(deck) {
  ensureDir(dataDir());
  fs.writeFileSync(deckPath(), JSON.stringify(deck, null, 2));
  return deck;
}

module.exports = { deckPath, loadDeck, saveDeck, defaultProfile };
