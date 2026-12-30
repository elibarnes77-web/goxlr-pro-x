'use strict';

/**
 * Map a Windows endpoint name to a GoXLR Live Levels channel.
 * Mic prefers Chat Mic, then Broadcast capture, then a plain mic name.
 * Render channels match System, Game, Chat, Music, and Sample by device name.
 */

function contains(hay, needle) {
  return String(hay || '').toLowerCase().includes(String(needle).toLowerCase());
}

function isGoXLRName(name) {
  return contains(name, 'goxlr') || contains(name, 'tc-helicon') || contains(name, 'tc helicon');
}

function micRank(name) {
  if (contains(name, 'chat mic')) return 3;
  if (contains(name, 'broadcast')) return 2;
  if (contains(name, 'microphone') || contains(name, 'mic')) return 1;
  return 0;
}

function channelForName(name, capture) {
  if (!isGoXLRName(name)) return null;
  if (capture) return micRank(name) ? 'Mic' : null;
  if (contains(name, 'broadcast')) return 'Broadcast';
  if (contains(name, 'system')) return 'System';
  if (contains(name, 'game')) return 'Game';
  if (contains(name, 'chat')) return 'Chat';
  if (contains(name, 'music')) return 'Music';
  if (contains(name, 'sample')) return 'Sample';
  return null;
}

function preferMic(currentName, nextName) {
  return micRank(nextName) > micRank(currentName);
}

module.exports = { channelForName, isGoXLRName, micRank, preferMic };
