'use strict';

/**
 * Official TC-Helicon GoXLR app Stream Deck link.
 *
 * Verified against public sources:
 * - Elgato Marketplace, GoXLR Plugin by TC Helicon v0.18 (5 Sep 2022):
 *   "Make changes to the routing table on your GoXLR or change your user profiles."
 * - dmarcak/goxlr-bridge: the plugin listens on TCP 6805; the GoXLR app connects to it.
 *   Only one program can own that port.
 * - oddbear/GoXLR-TouchPortal-Plugin: same link. Supported actions are the profile
 *   list, loading a profile, and routing-table changes.
 * - POV-XLR research of plugin v0.19: the app opens ws://127.0.0.1:6805/?GOXLRApp
 *   and speaks the two Stream Deck actions below.
 *
 * The official app is the WebSocket client. Pro X is the server, the same role
 * the Stream Deck plugin plays. The URL ws://127.0.0.1:6805/?GOXLRApp is the
 * address the official app dials, not a server hosted by the official app.
 *
 * This link cannot read or set fader volumes, mutes, cough, effects, knobs,
 * mic profile, lighting, or the sampler. It also cannot stream meters.
 * Pro X fills those gaps from Windows audio endpoints (WASAPI) and keeps
 * local sampler playback. It never writes the official app's files.
 */
const OFFICIAL_PORT = 6805;
const OFFICIAL_QUERY = 'GOXLRApp';

const OFFICIAL_CAN = [
  'List user profiles after the official app connects',
  'Load a user profile',
  'Turn a routing point on, off, or toggle it',
  'Receive profile and routing key-state updates the app sends back',
];

const OFFICIAL_CANNOT = [
  'Read fader volumes, mute buttons, cough, effects, knobs, or sampler state',
  'Set fader volume, mute, cough, effects, knobs, mic profile, or lighting',
  'Play, record, or clear device sampler pads',
  'Read microphone level',
  'Assign a fader to a channel',
];

const PROFILE_ACTION = 'com.tchelicon.goxlr.profilechange';
const ROUTING_ACTION = 'com.tchelicon.goxlr.routingtable';
const LEGACY_PROFILE_ACTION = 'com.tchelicon.goXLR.ChangeProfile';

const INPUT_TO_OFFICIAL = {
  Microphone: 'Mic',
  Mic: 'Mic',
  Chat: 'Chat',
  Music: 'Music',
  Game: 'Game',
  Console: 'Console',
  LineIn: 'Line In',
  'Line In': 'Line In',
  System: 'System',
  Samples: 'Samples',
  Sample: 'Samples',
};

const OUTPUT_TO_OFFICIAL = {
  Headphones: 'Headphones',
  BroadcastMix: 'Broadcast Mix',
  'Broadcast Mix': 'Broadcast Mix',
  LineOut: 'Line Out',
  'Line Out': 'Line Out',
  ChatMic: 'Chat Mic',
  'Chat Mic': 'Chat Mic',
  Sampler: 'Sampler',
  StreamMix2: null,
};

const INPUT_FROM_OFFICIAL = {
  Mic: 'Microphone',
  Chat: 'Chat',
  Music: 'Music',
  Game: 'Game',
  Console: 'Console',
  'Line In': 'LineIn',
  System: 'System',
  Samples: 'Samples',
};

const OUTPUT_FROM_OFFICIAL = {
  Headphones: 'Headphones',
  'Broadcast Mix': 'BroadcastMix',
  'Line Out': 'LineOut',
  'Chat Mic': 'ChatMic',
  Sampler: 'Sampler',
};

module.exports = {
  OFFICIAL_PORT,
  OFFICIAL_QUERY,
  OFFICIAL_CAN,
  OFFICIAL_CANNOT,
  PROFILE_ACTION,
  ROUTING_ACTION,
  LEGACY_PROFILE_ACTION,
  INPUT_TO_OFFICIAL,
  OUTPUT_TO_OFFICIAL,
  INPUT_FROM_OFFICIAL,
  OUTPUT_FROM_OFFICIAL,
};
