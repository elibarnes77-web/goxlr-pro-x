'use strict';

const L = window.SKIN_LAYOUT;
const BASE_LAYOUT = JSON.parse(JSON.stringify(window.SKIN_LAYOUT));
const TITLEBAR_PX = 30;
let fittedKey = '';
let fitting = false;

function replaceLayout(next) {
  Object.keys(L).forEach((key) => { delete L[key]; });
  Object.assign(L, next);
}
const HOME_CHANNELS = ['Mic', 'Music', 'Chat', 'Game', 'System'];
const PADS = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'];
const DEFAULT_ROUTES = {
  Headphones: ['Microphone'],
  BroadcastMix: ['Music', 'Chat', 'Game', 'System', 'Samples'],
  StreamMix2: ['Microphone', 'Music', 'Chat', 'Game', 'System', 'Samples'],
  LineOut: [],
  ChatMic: ['Microphone'],
};
const DEFAULT_DECK = [
  { label: 'Mic Mute', action: 'toggle-mute', channel: 'Mic', icon: 'mic' },
  { label: 'Cough', action: 'cough', icon: 'mute' },
  { label: 'Chat', action: 'toggle-mute', channel: 'Chat', icon: 'chat' },
  { label: 'Music', action: 'toggle-mute', channel: 'Music', icon: 'music' },
  { label: 'Game', action: 'toggle-mute', channel: 'Game', icon: 'game' },
  { label: 'Bank', action: 'bank-next', icon: 'layers' },
  { label: 'Intro', action: 'sample', bank: 'A', pad: 'TopLeft', icon: 'play' },
  { label: 'Stop', action: 'sample-stop', icon: 'stop' },
  { label: 'Record', action: 'record', bank: 'A', pad: 'TopRight', icon: 'rec' },
  { label: 'Profile', action: 'profile-step', dir: 1, icon: 'user' },
  { label: 'System', action: 'toggle-mute', channel: 'System', icon: 'sys' },
  { label: 'Lights', action: 'page', page: 'lighting', icon: 'sun' },
  { label: 'FX', action: 'toggle-fx', which: 'fx', icon: 'fx' },
  { label: 'Folder', action: 'folder', page: 1, icon: 'folder' },
  { label: 'Multi', action: 'multi', icon: 'multi', steps: [{ action: 'cough' }, { action: 'sample-stop' }] },
];

const state = {
  page: 'home',
  live: false,
  reason: 'utility-missing',
  status: null,
  serial: null,
  settings: {},
  micLevel: -72,
  catalog: {},
  playing: {},
  litPads: {},
  frozen: false,
  ledLive: {},
  backend: 'demo',
  backendLabel: 'Demo',
  controlMode: 'official',
  systemCheck: null,
  controlStatus: '',
  readOnly: false,
  notice: '',
  takeoverFailed: false,
  heldVolumes: {},
  clearArmed: false,
  peaks: {},
  meterSmooth: {},
  peakHold: {},
  deckDoc: null,
  deckPage: 0,
  deckStack: [],
  deckEdit: false,
  selectedKey: 0,
};

const players = {};
let drag = null;
let knobDrag = null;
let windowDrag = false;

function mixer() {
  if (!state.status || !state.serial) return null;
  return state.status.mixers[state.serial];
}
function isMini() {
  const m = mixer();
  return Boolean(m && (m.hardware.device_type === 'Mini' || m.effects == null));
}

const DECK_MODELS = [
  { id: 'all', label: 'Stream Deck (All Models)' },
  { id: 'mini', label: 'Stream Deck Mini' },
  { id: 'original', label: 'Stream Deck' },
  { id: 'xl', label: 'Stream Deck XL' },
  { id: 'mk2', label: 'Stream Deck MK.2' },
  { id: 'plus', label: 'Stream Deck +' },
  { id: 'pedal', label: 'Stream Deck Pedal' },
];

function deckModelLabel(id) {
  const found = DECK_MODELS.find((item) => item.id === id);
  return (found || DECK_MODELS[0]).label;
}

function nextDeckModel(id) {
  const index = Math.max(0, DECK_MODELS.findIndex((item) => item.id === id));
  return DECK_MODELS[(index + 1) % DECK_MODELS.length];
}
function cmd(name, args) {
  if (args === undefined) return name;
  return { [name]: args };
}
function deckProfile() {
  const doc = state.deckDoc;
  if (!doc || !doc.profiles) return null;
  return doc.profiles.find((profile) => profile.name === doc.activeProfile) || doc.profiles[0];
}

function deck() {
  const profile = deckProfile();
  if (profile && profile.pages && profile.pages[state.deckPage]) {
    const keys = profile.pages[state.deckPage].keys || [];
    return keys.concat(Array.from({ length: Math.max(0, 15 - keys.length) }, () => ({ label: '', action: 'none' }))).slice(0, 15);
  }
  const saved = state.settings.streamDeck;
  if (Array.isArray(saved) && saved.length === 15) return saved;
  return DEFAULT_DECK;
}

function paintBackendPill() {
  const pill = document.getElementById('status-pill');
  if (!pill) return;
  const label = state.controlStatus || state.backendLabel || 'Demo';
  pill.textContent = label;
  pill.dataset.backend = label;
  const toggle = document.getElementById('control-toggle');
  if (toggle) {
    const official = state.controlMode === 'official' || state.readOnly;
    const utilityReady = !state.systemCheck || state.systemCheck.utilityReady !== false;
    toggle.textContent = state.controlStatus || (official ? 'Official app' : 'Pro X control');
    toggle.dataset.mode = official ? 'official' : 'prox';
    toggle.disabled = Boolean(state.controlStatus) || (official && !utilityReady);
    toggle.title = official && !utilityReady ? 'Requires GoXLR Utility' : 'Switch GoXLR control';
  }
  const notice = document.getElementById('notice');
  if (notice) {
    notice.textContent = '';
    if (state.notice) {
      const text = document.createElement('span');
      text.textContent = state.notice;
      notice.appendChild(text);
      if (state.takeoverFailed) {
        const back = document.createElement('button');
        back.type = 'button';
        back.id = 'back-official';
        back.textContent = 'Back to official app';
        notice.appendChild(back);
      }
      if (state.launchTakeoverPending) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.id = 'cancel-launch-takeover';
        cancel.textContent = 'Cancel';
        notice.appendChild(cancel);
      }
    }
    notice.classList.toggle('hidden', !state.notice);
  }
}

function paintDeckFaces() {
  const keys = deck();
  keys.forEach((btn, i) => {
    const face = document.querySelector(`[data-deck-face="${i}"]`);
    if (!face) return;
    const on = deckKeyOn(btn);
    face.innerHTML = window.deckFaceHtml ? window.deckFaceHtml(btn) : (btn && btn.label ? btn.label : '');
    face.classList.toggle('on', Boolean(on));
    face.dataset.deckState = on ? 'on' : 'off';
    const blocked = deckBlockedReason(btn);
    face.classList.toggle('disabled', Boolean(blocked));
    const hit = document.querySelector(`[data-deck="${i}"]`);
    if (hit) {
      hit.disabled = Boolean(blocked);
      hit.title = blocked || (btn && btn.label) || `Deck ${i + 1}`;
    }
  });
}

function note(text) {
  state.notice = text;
  state.noticeSticky = true;
  paint();
}

function deckBlockedReason(btn) {
  if (!btn || !btn.action || btn.action === 'none') return 'No action assigned';
  if (btn.action === 'multi') {
    for (const step of btn.steps || []) {
      const reason = deckBlockedReason(step);
      if (reason) return reason;
    }
    return '';
  }
  const needsControl = ['mute-channel', 'toggle-mute', 'cough', 'bank-next', 'profile', 'profile-step', 'fx', 'toggle-fx', 'routing', 'fader-assign'].includes(btn.action);
  if (needsControl && (state.readOnly || state.controlMode === 'official')) return 'Requires Pro X control';
  if (needsControl && state.systemCheck && state.systemCheck.utilityReady === false && state.controlMode === 'prox' && state.live) return 'Requires GoXLR Utility';
  const needsSampler = ['sample', 'sample-stop', 'bank-next', 'record'].includes(btn.action);
  if (needsSampler && mixer() && !mixer().sampler) return 'Requires a full GoXLR';
  if ((btn.action === 'fx' || btn.action === 'toggle-fx') && mixer() && !mixer().effects) return 'Requires a full GoXLR';
  if (btn.action === 'record' && !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return 'Recording is unavailable';
  if (btn.action === 'obs-record' && !(state.systemCheck && state.systemCheck.obsReady)) return 'Requires OBS';
  if (btn.action === 'streamdeck-plugin' && !(state.systemCheck && state.systemCheck.byId && state.systemCheck.byId.streamdeck && state.systemCheck.byId.streamdeck.installed)) return 'Requires the Stream Deck app';
  return '';
}

function deckKeyOn(btn) {
  if (!btn || !mixer()) return false;
  if (btn.action === 'toggle-mute' || btn.action === 'mute-channel') return channelMuted(btn.channel);
  if (btn.action === 'cough') return mixer().cough_button.state !== 'Unmuted';
  if (btn.action === 'toggle-fx' || btn.action === 'fx') {
    const fx = mixer().effects;
    if (!fx) return false;
    if (btn.which === 'fx') return fx.is_enabled;
    return false;
  }
  return false;
}

let readbackTimer = null;

async function send(command) {
  if (state.readOnly) {
    state.notice = 'Official app is in control. Pro X is read-only.';
    paint();
    return { ok: false, readOnly: true };
  }
  const result = await window.prox.command({ serial: state.serial, command, demo: !state.live });
  if (result && result.status) state.status = result.status;
  if (result && result.error) {
    state.notice = result.error;
  }
  paint();
  return result;
}

function scheduleVolumeReadback() {
  if (!state.live) return;
  clearTimeout(readbackTimer);
  readbackTimer = setTimeout(async () => {
    if (drag) return;
    const snap = await window.prox.refresh();
    applySnap(snap);
    paint();
  }, 360);
}

function holdVolume(channel, value) {
  state.heldVolumes[channel] = Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
}

function shownVolume(channel, reported) {
  if (drag && drag.channel === channel) return drag.value;
  if (state.heldVolumes[channel] != null) {
    const held = state.heldVolumes[channel];
    if (reported == null || Math.abs(Number(reported) - held) <= 8) return held;
    delete state.heldVolumes[channel];
  }
  return reported ?? 0;
}

async function setChannelVolume(channel, value) {
  const volume = Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
  const m = mixer();
  if (m) m.levels.volumes[channel] = volume;
  holdVolume(channel, volume);
  state.ledLive[channel] = true;
  // Send the exact 0-255 byte. A nearby motorized settle must not rewrite the fader.
  const result = await send(cmd('SetVolume', [channel, volume]));
  if (m) m.levels.volumes[channel] = volume;
  scheduleVolumeReadback();
  paint();
  return result;
}

function channelMuted(channel) {
  const m = mixer();
  const fader = Object.entries(m.fader_status).find(([, info]) => info.channel === channel);
  if (fader) return fader[1].mute_state !== 'Unmuted';
  return (m.levels.volumes[channel] || 0) === 0;
}

function place(el, box) {
  el.style.left = `${box[0]}px`;
  el.style.top = `${box[1]}px`;
  el.style.width = `${box[2]}px`;
  el.style.height = `${box[3]}px`;
}

let reportedClient = null;

function clientSize() {
  const view = window.visualViewport;
  const widths = [window.innerWidth, document.documentElement.clientWidth];
  const heights = [window.innerHeight, document.documentElement.clientHeight];
  if (view && view.width) widths.push(view.width);
  if (view && view.height) heights.push(view.height);
  // Main reports the window content size in DIP. Use the smallest size so a
  // stale CSS viewport cannot leave the 1672px skin unscaled inside a smaller window.
  if (reportedClient && reportedClient.width) widths.push(reportedClient.width);
  if (reportedClient && reportedClient.height) heights.push(reportedClient.height);
  return {
    width: Math.max(1, Math.min(...widths.filter((value) => value > 0))),
    height: Math.max(1, Math.min(...heights.filter((value) => value > 0))),
  };
}

let fittingStage = false;

function fitStage() {
  if (fittingStage) return;
  fittingStage = true;
  try {
    fitStageNow();
  } finally {
    fittingStage = false;
  }
}

function fitStageNow() {
  const toast = document.getElementById('toast');
  const reserve = toast && !toast.classList.contains('hidden') ? 52 : 0;
  document.getElementById('viewport').classList.toggle('toast-open', reserve > 0);
  const size = clientSize();
  const contentW = Math.max(1, size.width);
  const contentH = Math.max(1, size.height - TITLEBAR_PX - reserve);
  const designW = BASE_LAYOUT.width;
  const designH = designW * (contentH / contentW);
  const key = `${Math.round(contentW)}x${Math.round(contentH)}`;
  if (key !== fittedKey && window.fitLayout) {
    replaceLayout(window.fitLayout(BASE_LAYOUT, designW, designH));
    fittedKey = key;
    const skin = document.getElementById('skin');
    if (!fitting && skin && skin.dataset.vector === '1') {
      fitting = true;
      buildSkin();
      fitting = false;
      if (state.status) paint();
    }
  }
  const scale = contentW / designW;
  const stage = document.getElementById('stage');
  // Zoom reflows the vector layout at the window's native resolution.
  // A CSS transform would bitmap-scale the stage and soften text and edges.
  stage.style.transform = 'none';
  stage.style.zoom = String(scale);
  stage.style.left = '0px';
  // Chromium zoom also scales the stage offset, so divide the title-bar inset back out.
  stage.style.top = `${TITLEBAR_PX / scale}px`;
  stage.style.width = `${L.width}px`;
  stage.style.height = `${L.height}px`;
  stage.dataset.scale = String(scale);
  stage.dataset.client = `${Math.round(size.width)}x${Math.round(size.height)}`;
  stage.dataset.dpr = String(window.devicePixelRatio || 1);
  stage.dataset.zoom = String(scale);
  stage.dataset.fit = L.stacked ? 'stack' : 'fill';
}

function stagePoint(event) {
  const rect = document.getElementById('stage').getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (L.width / rect.width),
    y: (event.clientY - rect.top) * (L.height / rect.height),
  };
}

function capTopFor(channel, volume) {
  const spec = L.faders[channel];
  if (volume === spec.homeVolume) return spec.cap[1];
  const capH = spec.cap[3];
  const travel = L.trackBottom - capH - L.trackTop;
  const pct = Math.max(0, Math.min(1, volume / 255));
  return L.trackBottom - capH - pct * travel;
}

function volumeFromStageY(channel, y) {
  const spec = L.faders[channel];
  const capH = spec.cap[3];
  const travel = L.trackBottom - capH - L.trackTop;
  const capTop = Math.max(L.trackTop, Math.min(L.trackBottom - capH, y - capH / 2));
  const pct = 1 - (capTop - L.trackTop) / travel;
  return Math.round(Math.max(0, Math.min(1, pct)) * 255);
}

const BLANK_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

function guardImage(img) {
  if (!img || img.dataset.guarded === '1') return img;
  img.dataset.guarded = '1';
  img.alt = '';
  img.addEventListener('error', () => {
    const fallback = img.dataset.fallback;
    if (fallback && img.getAttribute('src') !== fallback) {
      img.src = fallback;
      return;
    }
    // Drop the failed source before Chromium can paint its broken-image picture.
    img.src = BLANK_PIXEL;
    img.hidden = true;
  });
  if (img.complete && img.getAttribute('src') && img.naturalWidth === 0) {
    img.dispatchEvent(new Event('error'));
  }
  return img;
}

function clearMediaSession() {
  if (!navigator.mediaSession) return;
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = 'none';
}

document.addEventListener('error', (event) => {
  const img = event.target;
  if (!img || img.tagName !== 'IMG') return;
  guardImage(img);
}, true);

function buildSkin() {
  const layer = document.getElementById('layer');
  layer.innerHTML = '';
  const skin = document.getElementById('skin');
  if (window.buildVectorChrome) window.buildVectorChrome(skin, L);

  const addHit = (box, attrs, title) => {
    const el = document.createElement('button');
    el.className = 'hit';
    el.type = 'button';
    if (title) el.title = title;
    Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
    place(el, box);
    layer.appendChild(el);
    return el;
  };

  Object.entries(L.nav).forEach(([page, box]) => addHit(box, { 'data-page': page }, page));
  L.profiles.forEach(([name, x, y, w, h], slot) => addHit([x, y, w, h], { 'data-profile': name, 'data-profile-slot': String(slot) }, name));
  addHit(L.profileAdd, { id: 'profile-add' }, 'New profile');
  addHit(L.profileExport, { id: 'profile-export' }, 'Export profile');

  HOME_CHANNELS.forEach((channel) => {
    addHit(L.channels[channel], { 'data-mute-channel': channel }, channel);
    const track = addHit(L.faders[channel].track, { 'data-volume': channel }, `${channel} fader`);
    track.style.touchAction = 'none';
    addHit(L.mutes[channel], { 'data-mute-channel': channel }, `Mute ${channel}`);
    const cap = document.createElement('div');
    cap.className = 'sprite cap vx-cap';
    cap.dataset.cap = channel;
    layer.appendChild(cap);
  });

  Object.entries(L.presets).forEach(([preset, box]) => addHit(box, { 'data-preset': preset }, preset));
  Object.entries(L.knobs).forEach(([key, spec]) => {
    const hit = addHit([spec.cx - spec.r, spec.cy - spec.r, spec.r * 2, spec.r * 2], { 'data-knob': key }, key);
    hit.style.touchAction = 'none';
    const wrap = document.createElement('div');
    wrap.className = 'knob-wrap';
    wrap.dataset.knobWrap = key;
    place(wrap, [spec.cx - spec.r, spec.cy - spec.r, spec.r * 2, spec.r * 2]);
    const img = document.createElement('div');
    img.className = 'knob vx-knob';
    img.dataset.knobSprite = key;
    img.innerHTML = '<svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="32" fill="none" stroke="#22e5ff" stroke-width="2.4"/><circle cx="42" cy="42" r="27" fill="#101428" stroke="#b14cff" stroke-width="1.6"/><circle cx="42" cy="42" r="16" fill="#1a1630" stroke="#f0abfc" stroke-width="1.4"/><rect x="40" y="14" width="4" height="14" rx="2" fill="#f5d0fe"/></svg>';
    wrap.appendChild(img);
    const arc = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arc.setAttribute('class', 'knob-arc');
    arc.setAttribute('viewBox', '0 0 84 84');
    arc.dataset.knobArc = key;
    arc.hidden = false;
    arc.innerHTML = '<circle cx="42" cy="42" r="36" fill="none" stroke="rgba(177,76,255,0.35)" stroke-width="3"/><circle class="knob-arc-fill" cx="42" cy="42" r="36" fill="none" stroke="#22e5ff" stroke-width="3.5" stroke-linecap="round" transform="rotate(135 42 42)"/>';
    wrap.appendChild(arc);
    layer.appendChild(wrap);
  });
  Object.entries(L.fx).forEach(([which, box]) => addHit(box, { 'data-fx': which }, which));
  Object.entries(L.banks).forEach(([bank, box]) => addHit(box, { 'data-bank': bank }, `Bank ${bank}`));
  PADS.forEach((pad) => {
    ['A', 'B', 'C'].forEach((bank) => {
      const el = addHit(L.pads[pad], { 'data-sample': `${bank}:${pad}` }, pad);
      el.hidden = bank !== 'A';
      el.dataset.padBank = bank;
    });
  });
  addHit(L.clear, { 'data-clear': '1' }, 'Clear');
  addHit(L.cough, { 'data-cough': '1' }, 'Cough');
  addHit(L.deckToggle, { id: 'deck-enable' }, 'Stream Deck');
  addHit(L.deckModel, { id: 'deck-model-hit' }, 'Stream Deck model');
  L.deckKeys.forEach((box, i) => {
    addHit(box, { 'data-deck': String(i) }, `Deck ${i + 1}`);
    const face = document.createElement('div');
    face.className = 'deck-face';
    face.dataset.deckFace = String(i);
    place(face, box);
    layer.appendChild(face);
  });
  addHit(L.deckDetect, { id: 'deck-detect' }, 'Auto Detect');
  addHit(L.deckEdit, { id: 'deck-edit' }, 'Edit Layout');

  L.routeRows.forEach(([output, y, h]) => {
    L.routeCols.forEach(([input, x, w]) => {
      addHit([x, y, w, h], { 'data-route': `${input}|${output}` }, `${input} to ${output}`);
    });
  });
  Object.entries(L.proc).forEach(([id, box]) => {
    const hit = addHit(box, { 'data-proc': id }, id === 'agc' ? 'Requires the official GoXLR App' : id);
    if (id === 'agc') hit.disabled = true;
  });

  HOME_CHANNELS.forEach((channel) => {
    const fill = document.createElement('div');
    fill.className = 'meter-fill';
    fill.dataset.fill = channel;
    layer.appendChild(fill);
    const cover = document.createElement('div');
    cover.className = 'meter-cover';
    cover.dataset.meter = channel;
    layer.appendChild(cover);
  });
}

function setHiddenPads(bank) {
  document.querySelectorAll('#layer [data-sample][data-pad-bank]').forEach((el) => {
    el.hidden = el.dataset.padBank !== bank;
  });
}

function padButtonLabel(bank, pad) {
  const sample = state.catalog[`${bank}:${pad}`];
  if (sample && sample.ok && sample.name) return sample.name.replace(/\.[^.]+$/, '');
  const slot = padSlot(bank, pad);
  const name = slot && slot.samples && slot.samples[0] && slot.samples[0].name;
  return name || pad;
}

function paint() {
  const m = mixer();
  if (!m) {
    paintOverlay();
    return;
  }
  const layer = document.getElementById('layer');
  layer.querySelectorAll('.glow, .dim, .mute-on, .pad-on, .clear-on, .nav-cover, .profile-cover, .route-fix, .toggle-art, .mini-mask, .value-tip').forEach((el) => el.remove());

  HOME_CHANNELS.forEach((channel) => {
    const spec = L.faders[channel];
    const vol = shownVolume(channel, m.levels.volumes[channel]);
    const muted = channelMuted(channel);
    const cap = layer.querySelector(`[data-cap="${channel}"]`);
    const top = capTopFor(channel, vol);
    const pad = spec.capPad;
    place(cap, [spec.cap[0] - pad, top - pad, spec.cap[2] + pad * 2, spec.cap[3] + pad * 2]);
    state.ledLive[channel] = true;
    if (muted) {
      const mark = document.createElement('div');
      mark.className = 'mute-on';
      mark.dataset.muted = channel;
      place(mark, L.mutes[channel]);
      layer.appendChild(mark);
      const dim = document.createElement('div');
      dim.className = 'dim';
      place(dim, L.channels[channel]);
      layer.appendChild(dim);
    }
    if (drag && drag.channel === channel) {
      const tip = document.createElement('div');
      tip.className = 'value-tip';
      tip.dataset.faderValue = channel;
      tip.textContent = String(vol);
      tip.style.left = `${spec.cx}px`;
      tip.style.top = `${top}px`;
      layer.appendChild(tip);
    }
  });

  if (m.effects) {
    Object.entries(L.knobs).forEach(([key, spec]) => {
      const value = knobDrag && knobDrag.key === key && knobDrag.next != null ? knobDrag.next : knobValue(key);
      paintKnob(key, value);
    });
    if (m.effects.active_preset !== 'Preset2') {
      const glow = document.createElement('div');
      glow.className = 'glow';
      place(glow, L.presets[m.effects.active_preset] || L.presets.Preset2);
      layer.appendChild(glow);
      const dim = document.createElement('div');
      dim.className = 'dim';
      place(dim, L.presets.Preset2);
      layer.appendChild(dim);
    }
    const fxOn = {
      megaphone: m.effects.current.megaphone.is_enabled,
      robot: m.effects.current.robot.is_enabled,
      hardtune: m.effects.current.hard_tune.is_enabled,
      fx: m.effects.is_enabled,
    };
    const homeFx = { megaphone: false, robot: false, hardtune: false, fx: true };
    Object.entries(fxOn).forEach(([which, on]) => {
      if (Boolean(on) === homeFx[which]) return;
      const mark = document.createElement('div');
      mark.className = on ? 'glow' : 'dim';
      place(mark, L.fx[which]);
      layer.appendChild(mark);
    });
  }

  if (m.sampler) {
    setHiddenPads(m.sampler.active_bank);
    ['A', 'B', 'C'].forEach((bank) => {
      if (bank === m.sampler.active_bank && bank === 'A') return;
      const mark = document.createElement('div');
      mark.className = bank === m.sampler.active_bank ? 'glow' : 'dim';
      if (bank === 'A' && m.sampler.active_bank === 'A') return;
      place(mark, L.banks[bank]);
      if (bank !== m.sampler.active_bank && bank !== 'A') return;
      layer.appendChild(mark);
    });
    if (m.sampler.active_bank !== 'A') {
      const dim = document.createElement('div');
      dim.className = 'dim';
      place(dim, L.banks.A);
      layer.appendChild(dim);
    }
    PADS.forEach((pad) => {
      const key = `${m.sampler.active_bank}:${pad}`;
      const label = document.createElement('div');
      label.className = 'pad-label';
      label.dataset.padLabel = key;
      const sample = state.catalog[key];
      label.textContent = sample && sample.ok ? sample.name.replace(/\.[^.]+$/, '') : '';
      const box = L.pads[pad];
      place(label, [box[0], box[1] + box[3] - 14, box[2], 14]);
      layer.appendChild(label);
      if (!state.playing[key] && !state.litPads[key]) return;
      const glow = document.createElement('div');
      glow.className = 'pad-on';
      glow.dataset.playing = key;
      place(glow, (L.padArt && L.padArt[pad]) || L.pads[pad]);
      layer.appendChild(glow);
    });
    if (state.clearArmed) {
      const lit = document.createElement('div');
      lit.className = 'clear-on';
      lit.dataset.clearLit = '1';
      place(lit, L.clear);
      layer.appendChild(lit);
    }
  }
  paintDeckFaces();
  paintBackendPill();

  if (m.cough_button.state !== 'Unmuted') {
    const mark = document.createElement('div');
    mark.className = 'mute-on';
    mark.dataset.coughOn = '1';
    place(mark, L.cough);
    layer.appendChild(mark);
  }

  paintProfileList(m);

  const procOn = {
    gate: m.mic_status.noise_gate.enabled,
    comp: state.settings.compressorOn !== false,
    deess: state.settings.deesserOn !== false && m.levels.deess > 0,
    eq: state.settings.eqOn !== false,
    agc: false,
  };
  if (window.paintVectorChrome) {
    const volumes = {};
    const muted = {};
    HOME_CHANNELS.forEach((channel) => {
      volumes[channel] = shownVolume(channel, m.levels.volumes[channel]);
      muted[channel] = channelMuted(channel);
    });
    window.paintVectorChrome(L, {
      page: state.page,
      volumes,
      muted,
      preset: m.effects ? m.effects.active_preset : '',
      bank: m.sampler ? m.sampler.active_bank : 'A',
      fx: m.effects ? {
        megaphone: m.effects.current.megaphone.is_enabled,
        robot: m.effects.current.robot.is_enabled,
        hardtune: m.effects.current.hard_tune.is_enabled,
        fx: m.effects.is_enabled,
      } : {},
      proc: procOn,
      deckEnabled: state.settings.deckEnabled,
      deckModelLabel: deckModelLabel(state.settings.streamDeckModel),
      cough: m.cough_button && m.cough_button.state !== 'Unmuted',
      router: m.router,
    });
  }

  if (isMini()) {
    const mask = document.createElement('div');
    mask.className = 'mini-mask';
    place(mask, [L.device[0] + L.device[2] * 0.42, L.device[1] + 70, L.device[2] * 0.5, L.device[3] * 0.7]);
    mask.textContent = 'GoXLR Mini has no effects or sampler. Those controls are hidden.';
    layer.appendChild(mask);
  }

  paintMeters();
  paintToast();
  fitStage();
  paintOverlay();
}

function listedProfiles() {
  return (state.status && state.status.files && state.status.files.profiles) || [];
}

function profilesMatchSkin(names) {
  return names.length === L.profiles.length && names.every((name, index) => name === L.profiles[index][0]);
}

function paintProfileList(mixerState) {
  const names = listedProfiles();
  const active = mixerState.profile_name;
  const same = profilesMatchSkin(names);
  const layer = document.getElementById('layer');

  L.profiles.forEach((row, slot) => {
    const hit = layer.querySelector(`[data-profile-slot="${slot}"]`);
    const name = names[slot];
    if (!hit) return;
    if (name) {
      hit.hidden = false;
      hit.dataset.profile = name;
      hit.title = name;
    } else {
      hit.hidden = true;
      hit.removeAttribute('data-profile');
      hit.title = '';
    }
  });

  const activeSlot = names.indexOf(active);
  L.profiles.forEach((row, slot) => {
    const box = row.slice(1);
    const name = names[slot] || (same ? row[0] : '');
    if (!name) {
      const blank = document.createElement('div');
      blank.className = 'profile-cover profile-blank';
      place(blank, box);
      layer.appendChild(blank);
      return;
    }
    const on = same ? name === active : slot === activeSlot;
    const item = document.createElement('div');
    item.className = `profile-cover profile-live vx-profile${on ? ' on' : ''}`;
    item.dataset.profileName = name;
    item.dataset.profileIcon = String(slot);
    const iconName = VX_PROFILE_ICON[name] ? name : (row[0] || 'Custom');
    item.innerHTML = `<span class="ico">${vxSvg(VX_PROFILE_ICON[iconName] || VX_PROFILE_ICON.Custom)}</span><span>${name}</span>${on ? '<span class="check">✓</span>' : ''}`;
    place(item, box);
    layer.appendChild(item);
  });
}

function addSkinSprite(src, box, cls) {
  const img = guardImage(document.createElement('img'));
  img.className = `sprite ${cls}`;
  img.src = src;
  img.draggable = false;
  place(img, box);
  document.getElementById('layer').appendChild(img);
  return img;
}

function knobValue(key) {
  const fx = mixer().effects.current;
  if (key === 'reverb') return fx.reverb.amount;
  if (key === 'pitch') return fx.pitch.amount;
  if (key === 'echo') return fx.echo.amount;
  return fx.gender.amount;
}

function knobSpec(key) {
  const spec = L.knobs[key];
  if (key !== 'gender' || !spec || !window.KnobWheel) return spec;
  const gender = mixer() && mixer().effects && mixer().effects.current && mixer().effects.current.gender;
  const range = window.KnobWheel.genderRange(gender && gender.style);
  return { ...spec, min: range.min, max: range.max, home: range.home };
}

function paintMeterSegs(channel, level) {
  const segs = document.querySelector(`[data-meter-segs="${channel}"]`);
  if (!segs) return;
  const items = [...segs.children];
  const lit = level <= 0.001 ? 0 : Math.max(1, Math.round(level * items.length));
  items.forEach((seg, index) => {
    const on = index < lit;
    const t = items.length <= 1 ? 0 : index / (items.length - 1);
    seg.classList.toggle('on', on);
    seg.classList.toggle('mid', on && t >= 0.55 && t < 0.78);
    seg.classList.toggle('hot', on && t >= 0.78);
  });
}

function paintMeters() {
  const m = mixer();
  if (!m) return;
  HOME_CHANNELS.forEach((channel) => {
    const frame = L.meters[channel];
    const cover = document.querySelector(`[data-meter="${channel}"]`);
    const fill = document.querySelector(`[data-fill="${channel}"]`);
    const silenced = channelMuted(channel) || (channel === 'Mic' && m.cough_button.state !== 'Unmuted');
    if (state.frozen && !silenced) {
      place(cover, [frame[0], frame[1], frame[2], 0]);
      if (fill) fill.hidden = true;
      paintMeterSegs(channel, 0);
      cover.dataset.level = 'home';
      return;
    }
    const level = silenced ? 0 : smoothedMeter(channel);
    const shown = level.toFixed(3);
    const peak = String(state.peakHold[channel] || 0);
    if (cover && cover.dataset.level === shown && cover.dataset.peak === peak) return;
    const hidden = Math.round((1 - level) * frame[3]);
    place(cover, [frame[0], frame[1], frame[2], Math.max(0, hidden)]);
    if (fill) {
      fill.hidden = level <= 0.001;
      place(fill, [frame[0] + 8, frame[1] + 6, Math.max(1, frame[2] - 16), Math.max(1, frame[3] - 12)]);
      fill.style.clipPath = `inset(${Math.round((1 - level) * Math.max(1, frame[3] - 12))}px 0 0 0)`;
    }
    paintMeterSegs(channel, level);
    cover.dataset.level = shown;
    cover.dataset.peak = peak;
  });
}

function meterTarget(channel) {
  let peak = typeof state.peaks[channel] === 'number' ? Math.max(0, Math.min(1, state.peaks[channel])) : 0;
  if (channel === 'Mic' && Number.isFinite(state.micLevel)) {
    peak = Math.max(peak, Math.max(0, Math.min(1, (state.micLevel + 60) / 60)));
  }
  if (peak <= 0.001) return 0;
  return Math.min(1, Math.pow(peak, 0.55));
}

function smoothedMeter(channel) {
  const target = meterTarget(channel);
  const current = state.meterSmooth[channel] || 0;
  const next = current + (target - current) * (target > current ? 0.55 : 0.22);
  state.meterSmooth[channel] = next;
  const hold = state.peakHold[channel] || 0;
  state.peakHold[channel] = target >= hold ? target : Math.max(next, hold - 0.03);
  return next;
}

function meterHome(channel) {
  return { Mic: 0.62, Music: 0.7, Chat: 0.55, Game: 0.78, System: 0.48 }[channel];
}

function paintSetupNotice() {
  const noticeEl = document.getElementById('notice');
  if (!noticeEl || state.notice) return;
  if (!state.setup || !state.setup.message) return;
  noticeEl.classList.remove('hidden');
  noticeEl.textContent = '';
  const text = document.createElement('span');
  text.textContent = state.setup.message;
  noticeEl.appendChild(text);
  if (state.setup.link) {
    const link = document.createElement('button');
    link.type = 'button';
    link.id = 'setup-link';
    link.textContent = state.setup.linkLabel || 'Open download page';
    noticeEl.appendChild(link);
  }
}

function paintToast() {
  paintSetupNotice();
  const toast = document.getElementById('toast');
  if (state.takeoverFailed || state.live || state.settings.bannerDismissed || state.readOnly || state.controlMode === 'official' || state.backend === 'official-readonly') {
    toast.className = 'toast hidden';
    toast.innerHTML = '';
    return;
  }
  const why = state.reason === 'no-device' ? 'No GoXLR found.' : 'Utility is not running.';
  toast.className = 'toast';
  toast.innerHTML = `<span>${why} Demo mode.</span>
    <button id="retry">Retry</button>
    <button id="demo-full">Full</button>
    <button id="demo-mini">Mini</button>
    <button id="banner-dismiss" title="Dismiss">×</button>`;
}

let overlaySignature = '';

function paintOverlay() {
  const overlay = document.getElementById('overlay');
  if (state.page === 'home') {
    overlay.className = 'overlay hidden';
    overlay.innerHTML = '';
    overlaySignature = '';
    return;
  }
  const signature = [
    state.page,
    state.selectedKey,
    state.deckPage,
    state.page === 'deck' ? JSON.stringify((deck()[state.selectedKey] || {})) : '',
    state.page === 'setup' ? JSON.stringify((state.systemCheck && state.systemCheck.items) || []) : '',
    state.page === 'settings' ? 'settings' : '',
  ].join('|');
  if (signature === overlaySignature && overlay.querySelector('.panel')) {
    const panel = overlay.querySelector('.panel');
    if (panel && L.device) place(panel, L.device);
    return;
  }
  overlaySignature = signature;
  overlay.className = 'overlay';
  overlay.innerHTML = `<section class="panel"><div class="panel-logo">GOXLR PRO <span class="x">X</span></div><button class="panel-close" data-page="home" type="button">Home</button>${pageHtml()}</section>`;
  const panel = overlay.querySelector('.panel');
  if (panel && L.device) place(panel, L.device);
}

function setupHtml() {
  const check = state.systemCheck || { items: [] };
  const rows = (check.items || []).map((item) => {
    const missing = !item.installed;
    return `<div class="setup-row" data-setup-item="${item.id}">
      <div>
        <strong>${item.title}</strong>
        <span>${item.required ? 'Required' : 'Optional'}</span>
        <p class="setup-status">${item.status || 'Not found'}${item.detail ? ` · ${item.detail}` : ''}</p>
      </div>
      ${missing ? `<button type="button" data-get-it="${item.id}">Get it</button>` : ''}
    </div>`;
  }).join('');
  return `<h2>System check</h2>
    <p>Pro X works with the apps already on this PC, and it notices apps you install later. Nothing is downloaded unless you click Get it.</p>
    <div class="setup-list">${rows || '<p>Checking this PC…</p>'}</div>
    <div class="row">
      <button type="button" id="setup-recheck">Re-check</button>
      <button type="button" id="setup-continue">Continue</button>
    </div>`;
}

async function refreshSetup(forcePaint) {
  if (!window.prox.systemCheck) return;
  state.systemCheck = await window.prox.systemCheck();
  if (forcePaint || state.page === 'setup') paint();
  else paintDeckFaces();
}

function pageHtml() {
  const m = mixer();
  if (state.page === 'mixer') {
    const channels = ['Mic', 'Chat', 'Music', 'Game', 'Console', 'LineIn', 'System', 'Sample'];
    return `<h2>Mixer</h2><div class="mixer-faders">${channels.map((ch) => {
      const vol = shownVolume(ch, m.levels.volumes[ch]);
      const pct = Math.round((vol / 255) * 100);
      const muted = channelMuted(ch);
      return `<div class="mixer-fader"><span>${ch}</span>
        <div class="mixer-track" data-volume="${ch}" data-mixer="1">
          <div class="rail"></div>
          <div class="cap-mini" style="bottom:calc(${pct}% - 8px)"></div>
        </div>
        <button data-mute-channel="${ch}">${muted ? 'Muted' : 'Mute'}</button>
      </div>`;
    }).join('')}</div>`;
  }
  if (state.page === 'routing') {
    return `<h2>Routing</h2><p>Use the matrix on the Home skin, or toggle a route here.</p>
      <div class="row">${L.routeCols.map(([input]) => `<button data-route="${input}|Headphones">${input} → Headphones</button>`).join('')}</div>`;
  }
  if (state.page === 'effects') {
    if (!m.effects) return `<h2>Effects</h2><p>Effects are not available on the GoXLR Mini.</p>`;
    return `<h2>Effects</h2><div class="row">
      <button data-fx="megaphone">Megaphone</button><button data-fx="robot">Robot</button>
      <button data-fx="hardtune">Hardtune</button><button data-fx="fx">FX</button></div>`;
  }
  if (state.page === 'sampler') {
    if (!m.sampler) return `<h2>Sampler</h2><p>The sampler is not available on the GoXLR Mini.</p>`;
    const bank = m.sampler.active_bank;
    return `<h2>Sampler bank ${bank}</h2><div class="row">
      ${PADS.map((pad) => `<button data-sample="${bank}:${pad}">${padButtonLabel(bank, pad)}</button>`).join('')}
      <button data-clear="1">Clear</button></div>
      <p>Right-click a Home pad to replace its sound. Files are copied into this app's samples folder.</p>`;
  }
  if (state.page === 'deck') return deckEditorHtml();
  if (state.page === 'lighting') {
    const colour = (m.lighting.simple.Global && m.lighting.simple.Global.colour_one) || '7C3AED';
    return `<h2>Lighting</h2><label>Global colour <input type="color" id="global-colour" value="#${colour}" /></label>`;
  }
  if (state.page === 'profiles') {
    return `<h2>Profiles</h2><div class="row">${(state.status.files.profiles || []).map((name) => `<button data-profile="${name}">${name}</button>`).join('')}</div>
      <h2>Mic profiles</h2><div class="row">${((state.status.files && state.status.files.mic_profiles) || []).map((name) => `<button data-mic-profile="${name}">${name}</button>`).join('')}</div>
      <p>Active profile ${m.profile_name || ''}. Active mic profile ${m.mic_profile_name || ''}.</p>
      <div class="row"><button id="save-profile">Save profile</button><button id="profile-export">Export a copy</button></div>`;
  }
  if (state.page === 'setup') return setupHtml();
  if (state.page === 'settings') {
    return `<h2>Settings</h2>
      <p>Utility address</p><input id="host" value="${state.settings.host || '127.0.0.1'}" />
      <p>Utility port</p><input id="port" type="number" value="${state.settings.port || 14564}" />
      <p>Restore hotkey</p><input id="restore-hotkey" value="${state.settings.restoreHotkey || 'Control+Alt+Shift+G'}" />
      <p><label><input type="checkbox" id="take-control-on-start" ${state.settings.takeControlOnStart ? 'checked' : ''} /> Take control when Pro X starts</label></p>
      <p>Off by default. Pro X starts in official-app mode. If this is on, a 3-second notice lets you cancel before Pro X takes control.</p>
      <p>Panic restore: run GoXLR-Panic-Restore.vbs, or start this app with --restore. Hotkey ${state.settings.restoreHotkey || 'Control+Alt+Shift+G'} restores the official app even if this window is minimized.</p>
      <p>Unofficial fan-made tool. Not affiliated with TC-Helicon or GoXLR. Made by Eli Barnes · elibarnes77.com</p>
      <p>Sampler pads start empty. Right-click a pad to load your own sound.</p>
      <div class="row">
        <button id="save-settings">Save connection settings</button>
        <button id="open-data">Open this app's folder</button>
        <button id="import-profiles">Copy official profiles into this app</button>
        <button id="show-banner">Show connection help</button>
        <button id="open-setup">System check</button>
      </div>
      <p>Settings and replacement samples stay in this app's own folder. Official GoXLR files are not changed.</p>`;
  }
  return `<h2>${state.page}</h2>`;
}

async function toggleChannelMute(channel) {
  const m = mixer();
  const entry = Object.entries(m.fader_status).find(([, info]) => info.channel === channel);
  state.ledLive[channel] = true;
  if (!entry) {
    const vol = m.levels.volumes[channel] || 0;
    if (vol > 0) state.prevVolume = { ...(state.prevVolume || {}), [channel]: vol };
    const result = await setChannelVolume(channel, vol > 0 ? 0 : ((state.prevVolume && state.prevVolume[channel]) || 160));
    scheduleVolumeReadback();
    return result;
  }
  const next = entry[1].mute_state === 'Unmuted' ? 'MutedToAll' : 'Unmuted';
  const result = await send(cmd('SetFaderMuteState', [entry[0], next]));
  scheduleVolumeReadback();
  return result;
}

let audioContext = null;
const holdTimers = {};

function sampleAudioContext() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  return audioContext;
}

function logPlayback(bank, pad, payload, status, detail) {
  if (!window.prox || !window.prox.logPlayback) return;
  window.prox.logPlayback({
    bank,
    pad,
    name: payload && payload.name ? payload.name : '',
    status,
    detail: detail || (payload && payload.url) || '',
  }).catch(() => {});
}

function unlightPad(key) {
  state.playing[key] = false;
  state.litPads[key] = false;
  const glow = document.querySelector(`[data-playing="${key}"]`);
  if (glow) glow.remove();
}

function finishPad(key, player) {
  if (players[key] && players[key] !== player) return;
  players[key] = null;
  clearTimeout(holdTimers[key]);
  unlightPad(key);
  if (!Object.keys(players).some((name) => players[name] && !players[name].paused)) clearMediaSession();
  paint();
}

function padSlot(bank, pad) {
  const sampler = mixer() && mixer().sampler;
  return sampler && sampler.banks && sampler.banks[bank] ? sampler.banks[bank][pad] : null;
}

function padMode(bank, pad) {
  const slot = padSlot(bank, pad);
  return (slot && slot.function) || 'PlayNext';
}

function padHasSample(bank, pad) {
  const payload = state.catalog[`${bank}:${pad}`];
  return Boolean(payload && payload.ok && payload.url);
}

function fadeMs() {
  const settings = mixer() && mixer().settings;
  const fade = settings && Number(settings.fade_duration);
  return Number.isFinite(fade) && fade > 0 ? fade : 500;
}

let cachedSampleSink = null;
let sampleSinkLookup = null;

async function sampleSinkId() {
  if (cachedSampleSink != null) return cachedSampleSink;
  if (!sampleSinkLookup) sampleSinkLookup = lookupSampleSink();
  return sampleSinkLookup;
}

async function lookupSampleSink() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    cachedSampleSink = '';
    return '';
  }
  // A missing audio device can leave enumerateDevices pending. Pads still play on the default output.
  const devices = await Promise.race([
    navigator.mediaDevices.enumerateDevices(),
    new Promise((resolve) => setTimeout(() => resolve([]), 1500)),
  ]);
  const match = (devices || []).find((device) => {
    if (device.kind !== 'audiooutput') return false;
    const label = String(device.label || '');
    return /sample/i.test(label) && /goxlr|tc-helicon/i.test(label);
  });
  if (match && window.prox.log) window.prox.log(`sample sink ${match.label}`);
  cachedSampleSink = match ? match.deviceId : '';
  return cachedSampleSink;
}

async function playWithHtmlAudio(payload) {
  const audio = new Audio(payload.url);
  audio.preload = 'auto';
  const sink = await sampleSinkId();
  if (sink && audio.setSinkId) {
    try { await audio.setSinkId(sink); } catch (err) {
      if (window.prox.log) window.prox.log(`sample sink failed ${err.message}`);
    }
  }
  let startTimer = null;
  try {
    await Promise.race([
      audio.play(),
      new Promise((_, reject) => {
        startTimer = setTimeout(() => reject(new Error('Sample playback did not start')), 2000);
      }),
    ]);
  } catch (err) {
    try { audio.pause(); } catch (pauseErr) { /* already stopped */ }
    audio.removeAttribute('src');
    try { audio.load(); } catch (loadErr) { /* element already released */ }
    throw err;
  } finally {
    if (startTimer) clearTimeout(startTimer);
  }
  const player = {
    kind: 'html',
    startedAt: Date.now(),
    audio,
    get paused() { return audio.paused || audio.ended; },
    get ended() { return audio.ended; },
    pause() { audio.pause(); },
    fade(ms) {
      const started = Date.now();
      const from = audio.volume;
      const tick = () => {
        const t = Math.min(1, (Date.now() - started) / ms);
        audio.volume = from * (1 - t);
        if (t < 1 && !audio.paused) requestAnimationFrame(tick);
        else {
          audio.pause();
          if (player._ended) player._ended();
        }
      };
      tick();
    },
    onended(handler) {
      player._ended = handler;
      audio.onended = handler;
    },
  };
  return player;
}

async function playWithWebAudio(payload) {
  const ctx = sampleAudioContext();
  if (!ctx) throw new Error('WebAudio is unavailable');
  const sink = await sampleSinkId();
  if (sink && ctx.setSinkId) {
    try { await ctx.setSinkId(sink); } catch (err) {
      if (window.prox.log) window.prox.log(`sample sink failed ${err.message}`);
    }
  }
  const response = await fetch(payload.url);
  if (!response.ok) throw new Error(`Sample request failed (${response.status})`);
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.connect(gain);
  gain.connect(ctx.destination);
  const player = {
    kind: 'webaudio',
    startedAt: Date.now(),
    paused: false,
    source,
    get ended() { return player.paused; },
    pause() {
      if (player.paused) return;
      player.paused = true;
      try { source.stop(); } catch (err) { /* already stopped */ }
    },
    fade(ms) {
      if (player.paused) return;
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + ms / 1000);
      try { source.stop(now + ms / 1000); } catch (err) { /* already stopped */ }
    },
    onended(handler) { source.onended = handler; },
  };
  source.start();
  return player;
}

let padPress = null;
const playSerialByKey = {};

function lightPadNow(bank, pad) {
  const key = `${bank}:${pad}`;
  state.litPads[key] = true;
  state.playing[key] = true;
  const layer = document.getElementById('layer');
  if (layer.querySelector(`[data-playing="${key}"]`)) return;
  const glow = document.createElement('div');
  glow.className = 'pad-on';
  glow.dataset.playing = key;
  place(glow, (L.padArt && L.padArt[pad]) || L.pads[pad]);
  layer.appendChild(glow);
}

function armPadEnd(key, player, mode) {
  if (mode === 'Loop') return;
  const schedule = (seconds) => {
    if (players[key] !== player) return;
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 600) return;
    clearTimeout(holdTimers[key]);
    holdTimers[key] = setTimeout(() => {
      if (players[key] !== player) return;
      try { player.pause(); } catch (err) { /* already stopped */ }
      finishPad(key, player);
    }, Math.round(seconds * 1000) + 80);
  };
  if (player.audio) {
    if (Number.isFinite(player.audio.duration) && player.audio.duration > 0) schedule(player.audio.duration);
    else player.audio.addEventListener('loadedmetadata', () => schedule(player.audio.duration), { once: true });
    return;
  }
  if (player.source && player.source.buffer) schedule(player.source.buffer.duration);
}

function stopPadPlayback(key, fade) {
  const player = players[key];
  if (!player) {
    unlightPad(key);
    paint();
    return;
  }
  if (fade && player.fade) {
    player.fade(fadeMs());
    return;
  }
  player.pause();
  finishPad(key, player);
}

async function playPad(bank, pad, options = {}) {
  const key = `${bank}:${pad}`;
  const mode = options.mode || padMode(bank, pad);
  const playing = players[key] && !players[key].paused;
  if (playing && (mode === 'PlayStop' || mode === 'PlayFade' || mode === 'Loop')) {
    stopPadPlayback(key, mode === 'PlayFade');
    return;
  }
  const serial = (playSerialByKey[key] || 0) + 1;
  playSerialByKey[key] = serial;
  const payload = state.catalog[key];
  if (players[key]) {
    players[key].pause();
    players[key] = null;
  }
  clearTimeout(holdTimers[key]);
  state.playing[key] = true;
  state.litPads[key] = true;
  document.body.dataset.samplePlaying = key;
  document.body.dataset.samplePlaySeq = String(serial);
  lightPadNow(bank, pad);
  if (!payload || !payload.ok || !payload.url) {
    logPlayback(bank, pad, payload, 'failed', (payload && payload.error) || 'missing sample');
    unlightPad(key);
    paint();
    return;
  }
  logPlayback(bank, pad, payload, 'started', 'queued');
  try {
    const player = await playWithHtmlAudio(payload);
    if (serial !== playSerialByKey[key]) {
      player.pause();
      return;
    }
    if (mode === 'Loop' && player.audio) player.audio.loop = true;
    if (mode === 'Loop' && player.source) player.source.loop = true;
    players[key] = player;
    player.onended(() => finishPad(key, player));
    if (player.ended) finishPad(key, player);
    else armPadEnd(key, player, mode);
  } catch (htmlErr) {
    try {
      const player = await playWithWebAudio(payload);
      if (serial !== playSerialByKey[key]) {
        player.pause();
        return;
      }
      if (mode === 'Loop' && player.source) player.source.loop = true;
      players[key] = player;
      player.onended(() => finishPad(key, player));
      armPadEnd(key, player, mode);
    } catch (webErr) {
      unlightPad(key);
      logPlayback(bank, pad, payload, 'failed', webErr.message || htmlErr.message);
      paint();
    }
  }
  // Pro X pads play locally on the Sample endpoint. Utility PlayNextSample is
  // never sent from a pad click, including when that Utility slot is empty.
}

async function startPadRecord(bank, pad) {
  state.recording = `${bank}:${pad}`;
  lightPadNow(bank, pad);
  if (window.prox.log) window.prox.log(`record start ${bank}:${pad}`);
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      state.recording = null;
      state.notice = 'Recording is unavailable';
      paint();
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data && event.data.size) chunks.push(event.data); };
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const buffer = await blob.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buffer));
      if (window.prox.saveRecording) {
        const saved = await window.prox.saveRecording(bank, pad, bytes);
        if (saved && saved.sample) state.catalog[`${bank}:${pad}`] = saved.sample;
      }
      if (window.prox.log) window.prox.log(`record saved ${bank}:${pad}`);
      state.recording = null;
      paint();
    };
    state.recorder = recorder;
    recorder.start();
  } catch (err) {
    state.recording = null;
    state.notice = 'Recording is unavailable';
    if (window.prox.log) window.prox.log(`record unavailable ${err.message}`);
    paint();
  }
}

function stopPadRecord() {
  if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop();
  state.recorder = null;
}

function stopAllSamples() {
  Object.keys(players).forEach((key) => {
    if (players[key]) players[key].pause();
    players[key] = null;
    state.playing[key] = false;
    state.litPads[key] = false;
    clearTimeout(holdTimers[key]);
  });
  document.body.dataset.samplePlaying = '';
  clearMediaSession();
}

async function clearSampler() {
  // Clear pressed alone stops playback and arms Clear, matching the request:
  // while Clear is lit, the next pad press clears that pad.
  stopAllSamples();
  state.clearArmed = !state.clearArmed;
  const sampler = mixer() && mixer().sampler;
  if (sampler && state.backend === 'utility') {
    const bank = sampler.active_bank;
    for (const pad of PADS) {
      const slot = sampler.banks && sampler.banks[bank] && sampler.banks[bank][pad];
      if (!slot || !slot.is_playing) continue;
      await window.prox.command({ serial: state.serial, command: cmd('StopSamplePlayback', [bank, pad]), demo: false });
    }
  }
  if (window.prox.log) window.prox.log(state.clearArmed ? 'clear armed' : 'clear disarmed');
  paint();
}

async function clearPadSample(bank, pad) {
  const result = await window.prox.clearSample(bank, pad);
  if (result && result.catalog) state.catalog = result.catalog;
  state.clearArmed = false;
  state.playing[`${bank}:${pad}`] = false;
  state.litPads[`${bank}:${pad}`] = false;
  if (state.backend === 'utility' && mixer() && mixer().sampler) {
    const slot = mixer().sampler.banks[bank] && mixer().sampler.banks[bank][pad];
    const samplesOnPad = slot && Array.isArray(slot.samples) ? slot.samples : [];
    for (let index = samplesOnPad.length - 1; index >= 0; index -= 1) {
      await window.prox.command({ serial: state.serial, command: cmd('RemoveSampleByIndex', [bank, pad, index]), demo: false });
    }
  }
  if (window.prox.log) window.prox.log(`cleared pad ${bank}:${pad}`);
  paint();
}

function applySnap(snap) {
  state.live = Boolean(snap.live);
  state.reason = snap.reason;
  state.backend = snap.backend || (snap.live ? 'utility' : 'demo');
  state.backendLabel = snap.backendLabel || (state.backend === 'utility' ? 'Pro X control' : state.backend === 'official' ? 'Official App' : 'Demo');
  state.controlMode = snap.controlMode || 'official';
  state.setup = snap.setup || null;
  if (snap.systemCheck) state.systemCheck = snap.systemCheck;
  state.controlStatus = snap.controlStatus || '';
  state.readOnly = Boolean(snap.readOnly);
  if (snap.notice) {
    state.notice = snap.notice;
    state.noticeSticky = false;
  } else if (!state.noticeSticky) {
    state.notice = '';
  }
  state.takeoverFailed = Boolean(snap.takeoverFailed);
  state.launchTakeoverPending = Boolean(snap.launchTakeoverPending);
  state.status = snap.status;
  state.settings = snap.settings || {};
  const serials = Object.keys((snap.status && snap.status.mixers) || {});
  state.serial = snap.serial || serials[0] || null;
  if (snap.audio && snap.audio.peaks) state.peaks = { ...state.peaks, ...snap.audio.peaks };
}

async function boot() {
  clearMediaSession();
  fitStage();
  window.addEventListener('resize', fitStage);
  buildSkin();
  const snap = await window.prox.bootstrap();
  applySnap(snap);
  state.catalog = await window.prox.sampleCatalog();
  if (snap.systemCheck) state.systemCheck = snap.systemCheck;
  if (!state.settings.setupSeen) state.page = 'setup';
  try {
    state.deckDoc = await window.prox.loadDeck();
  } catch (err) {
    state.deckDoc = null;
  }
  if (window.prox.onClientSize) {
    window.prox.onClientSize((size) => {
      reportedClient = size;
      fitStage();
    });
  }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitStage);
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(() => fitStage());
    observer.observe(document.documentElement);
  }
  window.prox.onStatus((next) => {
    if (drag || knobDrag) return;
    const page = state.page;
    applySnap(next);
    state.page = page;
    paint();
  });
  if (window.prox.onMeters) {
    window.prox.onMeters((audio) => {
      if (!audio || !audio.peaks) return;
      state.peaks = audio.peaks;
    });
  }
  setInterval(async () => {
    if (state.frozen || document.hidden) return;
    const mic = await window.prox.micLevel();
    state.micLevel = mic.level;
    // Utility 1.2.4 has a live mic level. Use it even when the WASAPI mic peak is 0.
    if (mic.source === 'utility' && Number.isFinite(mic.level)) {
      const utilityPeak = Math.max(0, Math.min(1, (mic.level + 60) / 60));
      state.peaks.Mic = Math.max(Number(state.peaks.Mic) || 0, utilityPeak);
    }
  }, 50);
  setInterval(() => {
    if (state.frozen || document.hidden) return;
    paintMeters();
  }, 33);
  if (window.prox.onFocus) {
    window.prox.onFocus(() => { refreshSetup(state.page === 'setup'); });
  }
  setInterval(() => {
    if (document.hidden) return;
    refreshSetup(state.page === 'setup');
  }, 3000);
  fitStage();
  paint();
  document.body.dataset.proxReady = '1';
}

window.__proxFreeze = () => {
  state.frozen = true;
  paintMeters();
};
window.__proxShowMeters = (peaks) => {
  state.frozen = false;
  state.peaks = { ...state.peaks, ...(peaks || {}) };
  HOME_CHANNELS.forEach((channel) => {
    state.meterSmooth[channel] = Math.max(0, Math.min(1, Number(state.peaks[channel]) || 0));
  });
  paintMeters();
};
window.__proxAudio = () => ({
  playing: { ...state.playing },
  keys: Object.keys(players).filter((key) => players[key] && !players[key].paused),
  urls: Object.fromEntries(Object.entries(state.catalog).map(([key, sample]) => [key, sample && sample.url])),
});
window.__proxSetChannelVolume = (channel, value) => setChannelVolume(channel, value);
window.__proxView = () => ({
  notice: state.notice || '',
  page: state.page,
  settings: state.settings,
  mixer: mixer(),
  controlMode: state.controlMode,
  readOnly: state.readOnly,
  clearArmed: Boolean(state.clearArmed),
  deckPage: state.deckPage,
  selectedKey: state.selectedKey,
  catalog: state.catalog,
});

document.getElementById('control-toggle').addEventListener('pointerdown', (event) => {
  event.stopPropagation();
});
document.getElementById('control-toggle').addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  const result = await window.prox.toggleControl();
  if (result && result.snap) applySnap(result.snap);
  paint();
});
document.getElementById('titlebar').addEventListener('pointerdown', (event) => {
  if (event.target.closest('button') || event.target.closest('#status-pill')) return;
  windowDrag = true;
  window.prox.windowDrag({ phase: 'start', screenX: event.screenX, screenY: event.screenY });
});
function noteFaderMove(event) {
  if (!drag) return false;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  if (!drag.moved && Math.hypot(dx, dy) < 3) return false;
  drag.moved = true;
  return true;
}

window.addEventListener('pointermove', (event) => {
  if (windowDrag) window.prox.windowDrag({ phase: 'move', screenX: event.screenX, screenY: event.screenY });
  if (drag && !drag.mixer && noteFaderMove(event)) {
    const point = stagePoint(event);
    drag.value = volumeFromStageY(drag.channel, point.y);
    const m = mixer();
    if (m) m.levels.volumes[drag.channel] = drag.value;
    state.ledLive[drag.channel] = true;
    paint();
  }
  if (knobDrag) {
    const spec = knobSpec(knobDrag.key);
    let next;
    if (knobDrag.circular) {
      const point = stagePoint(event);
      const angle = Math.atan2(point.y - spec.cy, point.x - spec.cx);
      let delta = angle - knobDrag.angle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      knobDrag.angle = angle;
      knobDrag.value += delta * ((spec.max - spec.min) / (Math.PI * 1.5));
      next = knobDrag.value;
    } else {
      const delta = knobDrag.y - event.clientY;
      next = knobDrag.value + delta * ((spec.max - spec.min) / 140);
    }
    knobDrag.next = Math.max(spec.min, Math.min(spec.max, Math.round(next)));
    applyKnobPreview(knobDrag.key, knobDrag.next);
  }
});
window.addEventListener('pointerup', async () => {
  if (windowDrag) {
    windowDrag = false;
    window.prox.windowDrag({ phase: 'end' });
  }
  if (drag) {
    const current = drag;
    drag = null;
    // A click that does not move the fader must not rewrite Utility.
    if (current.moved && current.value !== current.startValue) {
      await setChannelVolume(current.channel, current.value);
    } else {
      paint();
    }
  }
  if (knobDrag) {
    const current = knobDrag;
    knobDrag = null;
    await commitKnob(current.key, current.next == null ? current.value : current.next);
  }
});

function paintKnob(key, value) {
  const spec = knobSpec(key);
  const img = document.querySelector(`[data-knob-sprite="${key}"]`);
  const base = document.querySelector(`[data-knob-base="${key}"]`);
  const arc = document.querySelector(`[data-knob-arc="${key}"]`);
  if (!img || !spec) return;
  img.hidden = false;
  if (base) base.hidden = true;
  if (arc) arc.hidden = false;
  const span = spec.max - spec.min || 1;
  const delta = ((value - spec.home) / span) * 270;
  img.style.transformOrigin = '50% 50%';
  img.style.transform = `rotate(${delta}deg)`;
  const fill = arc && arc.querySelector('.knob-arc-fill');
  if (fill) {
    const radius = 36;
    const circ = 2 * Math.PI * radius;
    const portion = Math.max(0, Math.min(1, (value - spec.min) / span)) * 0.75;
    fill.style.strokeDasharray = `${circ * portion} ${circ}`;
  }
}

function applyKnobPreview(key, value) {
  paintKnob(key, value);
}

async function commitKnob(key, value, asWrite) {
  const spec = knobSpec(key);
  const amount = spec ? Math.max(spec.min, Math.min(spec.max, Math.round(Number(value) || 0))) : value;
  if (key === 'reverb') return send(cmd('SetReverbAmount', amount));
  if (key === 'pitch') return send(cmd('SetPitchAmount', amount));
  if (key === 'echo') return send(cmd('SetEchoAmount', amount));
  if (key === 'gender') {
    const gender = mixer().effects.current.gender || {};
    const range = window.KnobWheel.genderRange(gender.style);
    const write = asWrite
      ? Math.max(range.min, Math.min(range.max, Math.round(Number(value) || 0)))
      : window.KnobWheel.genderWriteForDisplay(gender.style, value);
    return send(cmd('SetGenderAmount', write));
  }
}

document.addEventListener('pointerdown', (event) => {
  const track = event.target.closest('[data-volume]');
  if (track) {
    event.preventDefault();
    const channel = track.dataset.volume;
    const current = shownVolume(channel, mixer() && mixer().levels.volumes[channel]);
    drag = {
      channel,
      value: current,
      startValue: current,
      moved: false,
      mixer: Boolean(track.dataset.mixer),
      startX: event.clientX,
      startY: event.clientY,
    };
    try { track.setPointerCapture(event.pointerId); } catch (err) { /* capture is best-effort */ }
    return;
  }
  const knob = event.target.closest('[data-knob]');
  if (knob && mixer() && mixer().effects) {
    const spec = knobSpec(knob.dataset.knob);
    const point = stagePoint(event);
    const dist = Math.hypot(point.x - spec.cx, point.y - spec.cy);
    knobDrag = {
      key: knob.dataset.knob,
      y: event.clientY,
      value: knobValue(knob.dataset.knob),
      circular: dist > 16,
      angle: Math.atan2(point.y - spec.cy, point.x - spec.cx),
    };
    try { knob.setPointerCapture(event.pointerId); } catch (err) { /* capture is best-effort */ }
    return;
  }
  const pad = event.target.closest('[data-sample]');
  if (pad && !pad.hidden && !pad.closest('#menu')) {
    event.preventDefault();
    const [bank, padName] = pad.dataset.sample.split(':');
    if (state.clearArmed) {
      clearPadSample(bank, padName);
      padPress = null;
      return;
    }
    const now = Date.now();
    if (state.lastPadPressKey === `${bank}:${padName}` && now - (state.lastPadPressAt || 0) < 30) return;
    state.lastPadPressKey = `${bank}:${padName}`;
    state.lastPadPressAt = now;
    padPress = { bank, pad: padName, at: now, recorded: false };
    lightPadNow(bank, padName);
    if (padHasSample(bank, padName)) {
      playPad(bank, padName);
      return;
    }
    // Empty pads record only after a hardware-length hold.
    padPress.timer = setTimeout(() => {
      if (!padPress) return;
      padPress.recorded = true;
      startPadRecord(bank, padName);
    }, 1000);
    return;
  }
  const deckHit = event.target.closest('[data-deck]');
  if (deckHit) deckHit.classList.add('down');
  const face = deckHit && document.querySelector(`[data-deck-face="${deckHit.dataset.deck}"]`);
  if (face) face.classList.add('down');
});

document.addEventListener('pointerup', () => {
  document.querySelectorAll('.deck-face.down').forEach((el) => el.classList.remove('down'));
  if (!padPress) return;
  const current = padPress;
  padPress = null;
  clearTimeout(current.timer);
  if (current.recorded) {
    stopPadRecord();
    return;
  }
  const mode = padMode(current.bank, current.pad);
  if (mode === 'StopOnRelease' || mode === 'FadeOnRelease') {
    stopPadPlayback(`${current.bank}:${current.pad}`, mode === 'FadeOnRelease');
    return;
  }
  if (!padHasSample(current.bank, current.pad)) {
    unlightPad(`${current.bank}:${current.pad}`);
    note(`No sound on ${current.bank} ${current.pad}. Hold to record, or right-click to choose a file.`);
  }
});

document.addEventListener('dblclick', async (event) => {
  const knob = event.target.closest('[data-knob]');
  if (!knob || !mixer() || !mixer().effects) return;
  const key = knob.dataset.knob;
  await commitKnob(key, knobSpec(key).home);
});

function mixerVolumeFromTrack(track, event) {
  const rect = track.getBoundingClientRect();
  const pct = 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
  return Math.round(pct * 255);
}
function paintMixerTrack(track, value) {
  const pct = Math.round((value / 255) * 100);
  const cap = track.querySelector('.cap-mini');
  if (cap) cap.style.bottom = `calc(${pct}% - 8px)`;
}

document.addEventListener('pointermove', (event) => {
  if (drag && drag.mixer && noteFaderMove(event)) {
    const track = document.querySelector(`.mixer-track[data-volume="${drag.channel}"]`);
    if (!track) return;
    drag.value = mixerVolumeFromTrack(track, event);
    paintMixerTrack(track, drag.value);
  }
});

document.addEventListener('wheel', async (event) => {
  const direction = window.KnobWheel.wheelDirection(event.deltaY);
  if (!direction) return;
  const track = event.target.closest('[data-volume]');
  if (track) {
    event.preventDefault();
    const channel = track.dataset.volume;
    const current = shownVolume(channel, mixer().levels.volumes[channel] || 0);
    const next = Math.max(0, Math.min(255, current + direction * 6));
    await setChannelVolume(channel, next);
    return;
  }
  const knob = event.target.closest('[data-knob]');
  if (!knob || !mixer() || !mixer().effects) return;
  event.preventDefault();
  const key = knob.dataset.knob;
  const spec = knobSpec(key);
  const gender = key === 'gender' ? (mixer().effects.current.gender || {}) : null;
  const next = window.KnobWheel.nextKnobValue(key, knobValue(key), direction, spec, gender);
  if (key === 'gender') {
    const currentWrite = window.KnobWheel.nextKnobValue(key, knobValue(key), 0, spec, gender);
    if (next === currentWrite) return;
    await commitKnob(key, next, true);
    return;
  }
  if (next === knobValue(key)) return;
  await commitKnob(key, next);
}, { passive: false });

document.addEventListener('click', async (event) => {
  const t = event.target.closest('button');
  if (!t) return;
  if (t.dataset.win) return window.prox.windowControl(t.dataset.win);
  if (t.dataset.page) {
    const next = t.dataset.page;
    const blocked = isMini() && (next === 'effects' || next === 'sampler');
    if (blocked) {
      note(next === 'effects' ? 'Requires a full GoXLR for Effects.' : 'Requires a full GoXLR for the sampler.');
      return;
    }
    if (state.page === next) {
      note(`${t.textContent.trim() || next} is already open.`);
      return;
    }
    state.page = next;
    paint();
    return;
  }
  if (t.id === 'retry') {
    applySnap(await window.prox.bootstrap());
    note(state.live ? 'Utility is connected.' : 'Still in demo mode. Utility is not running.');
    return;
  }
  if (t.id === 'back-official') {
    const result = await window.prox.restoreOfficial('takeover-failed');
    if (result && result.snap) applySnap(result.snap);
    paint();
    return;
  }
  if (t.id === 'cancel-launch-takeover') {
    const snap = await window.prox.cancelLaunchTakeover();
    if (snap) applySnap(snap);
    state.launchTakeoverPending = false;
    note('Staying with the official app.');
    return;
  }
  if (t.id === 'demo-full' || t.id === 'demo-mini') {
    const device = t.id === 'demo-mini' ? 'Mini' : 'Full';
    applySnap(await window.prox.setDemoDevice(device));
    note(`Demo device: ${device}.`);
    return;
  }
  if (t.id === 'banner-dismiss') {
    state.settings = await window.prox.saveSettings({ ...state.settings, bannerDismissed: true });
    note('Connection help hidden.');
    return;
  }
  if (t.dataset.profile) {
    const result = await send(cmd('LoadProfile', [t.dataset.profile, false]));
    if (!result || result.ok !== false) note(`Loaded profile ${t.dataset.profile}.`);
    return;
  }
  if (t.dataset.micProfile) {
    const result = await send(cmd('LoadMicProfile', [t.dataset.micProfile, false]));
    if (!result || result.ok !== false) note(`Loaded mic profile ${t.dataset.micProfile}.`);
    return;
  }
  if (t.dataset.muteChannel) return toggleChannelMute(t.dataset.muteChannel);
  if (t.dataset.cough) {
    const next = mixer().cough_button.state === 'Unmuted' ? 'MutedToAll' : 'Unmuted';
    return send(cmd('SetCoughMuteState', next));
  }
  if (t.dataset.fx) return toggleFx(t.dataset.fx);
  if (t.dataset.preset) {
    const result = await send(cmd('SetActiveEffectPreset', t.dataset.preset));
    if (!result || result.ok !== false) note(`Preset ${t.dataset.preset} selected.`);
    return;
  }
  if (t.dataset.bank) {
    const result = await send(cmd('SetActiveSamplerBank', t.dataset.bank));
    if (!result || result.ok !== false) note(`Bank ${t.dataset.bank} selected.`);
    return;
  }
  if (t.dataset.clear) return clearSampler();
  if (t.id === 'menu-choose') {
    const [bank, pad] = t.dataset.chooseSample.split(':');
    hideMenu();
    const result = await window.prox.chooseSample(bank, pad);
    if (result && result.sample) {
      state.catalog[`${bank}:${pad}`] = result.sample;
      note(`Loaded a sound on ${bank} ${pad}.`);
    } else {
      note('Sound picker closed.');
    }
    return;
  }
  if (t.dataset.sample) {
    // Playback starts on pointerdown so the pad lights immediately and one press plays once.
    return;
  }
  if (t.dataset.route) {
    const [input, output] = t.dataset.route.split('|');
    const on = mixer().router[input] && mixer().router[input][output];
    return send(cmd('SetRouter', [input, output, !on]));
  }
  if (t.dataset.proc) return toggleProc(t.dataset.proc);
  if (t.dataset.deck != null) return runDeck(deck()[Number(t.dataset.deck)], Number(t.dataset.deck));
  if (t.id === 'deck-model-hit') {
    const next = nextDeckModel(state.settings.streamDeckModel);
    state.settings = await window.prox.saveSettings({ ...state.settings, streamDeckModel: next.id });
    note(`Stream Deck model: ${next.label}`);
    return;
  }
  if (t.id === 'deck-enable') {
    state.settings = await window.prox.saveSettings({ ...state.settings, deckEnabled: state.settings.deckEnabled === false });
    paint();
    return;
  }
  if (t.id === 'deck-detect') {
    const result = window.prox.detectDeck ? await window.prox.detectDeck() : { message: 'No Stream Deck found. The on-screen deck is ready.' };
    state.notice = (result && result.message) || 'No Stream Deck found. The on-screen deck is ready.';
    state.noticeSticky = true;
    paint();
    return;
  }
  if (t.id === 'setup-link') {
    if (window.prox.openSetupLink) await window.prox.openSetupLink();
    note('Opened the download page.');
    return;
  }
  if (t.id === 'open-setup') {
    state.page = 'setup';
    await refreshSetup(true);
    return;
  }
  if (t.id === 'setup-recheck') {
    await refreshSetup(true);
    note('System check updated.');
    return;
  }
  if (t.id === 'setup-continue') {
    state.settings = await window.prox.saveSettings({ ...state.settings, setupSeen: true });
    state.page = 'home';
    paint();
    return;
  }
  if (t.dataset.getIt) {
    if (window.prox.openDownload) await window.prox.openDownload(t.dataset.getIt);
    note(`Opened the download page for ${t.dataset.getIt}.`);
    return;
  }
  if (t.id === 'deck-edit') {
    state.page = 'deck';
    paint();
    return;
  }
  if (t.dataset.editKey != null) {
    const next = Number(t.dataset.editKey);
    if (state.selectedKey === next) {
      note(`Key ${next + 1} is already selected.`);
      return;
    }
    state.selectedKey = next;
    paint();
    return;
  }
  if (t.dataset.assignAction) {
    const profile = deckProfile();
    if (!profile) return;
    const key = profile.pages[state.deckPage].keys[state.selectedKey] || { label: t.textContent };
    key.action = t.dataset.assignAction;
    key.label = key.label || t.textContent;
    profile.pages[state.deckPage].keys[state.selectedKey] = key;
    await window.prox.saveDeck(state.deckDoc);
    note(`Assigned ${t.textContent.trim()} to key ${state.selectedKey + 1}.`);
    return;
  }
  if (t.id === 'deck-save-key') {
    const profile = deckProfile();
    if (!profile) return;
    const key = profile.pages[state.deckPage].keys[state.selectedKey] || {};
    key.label = document.getElementById('deck-title').value;
    key.action = document.getElementById('deck-action').value;
    key.icon = document.getElementById('deck-icon').value;
    key.state = document.getElementById('deck-state').value;
    profile.pages[state.deckPage].keys[state.selectedKey] = key;
    state.deckDoc = await window.prox.saveDeck(state.deckDoc);
    if (window.prox.log) window.prox.log(`deck saved key ${state.selectedKey}`);
    note(`Saved key ${state.selectedKey + 1}.`);
    return;
  }
  if (t.id === 'profile-add') {
    const name = window.prompt('Name the new profile', 'Custom');
    if (name) return send(cmd('NewProfile', name));
  }
  if (t.id === 'profile-export') {
    const result = await window.prox.exportProfile();
    const message = result && result.file ? `Saved a copy to ${result.file}` : 'Export failed.';
    window.alert(result && result.file ? `Saved a copy to:\n${result.file}` : 'Export failed.');
    note(message);
    return;
  }
  if (t.id === 'save-profile') {
    const result = await send('SaveProfile');
    if (!result || result.ok !== false) note('Profile saved.');
    return;
  }
  if (t.id === 'save-settings') {
    const saved = await window.prox.saveSettings({
      ...state.settings,
      host: document.getElementById('host').value.trim() || '127.0.0.1',
      port: Number(document.getElementById('port').value) || 14564,
      restoreHotkey: (document.getElementById('restore-hotkey') && document.getElementById('restore-hotkey').value.trim()) || 'Control+Alt+Shift+G',
      takeControlOnStart: Boolean(document.getElementById('take-control-on-start') && document.getElementById('take-control-on-start').checked),
    });
    if (saved && saved.error) {
      note(saved.error);
      return;
    }
    state.settings = saved;
    applySnap(await window.prox.bootstrap());
    note('Connection settings saved.');
    return;
  }
  if (t.id === 'show-banner') {
    const saved = await window.prox.saveSettings({ ...state.settings, bannerDismissed: false });
    if (saved && !saved.error) state.settings = saved;
    note('Connection help is showing.');
    return;
  }
  if (t.id === 'open-data') {
    await window.prox.openDataFolder();
    note("Opened this app's folder.");
    return;
  }
  if (t.id === 'import-profiles') {
    const result = await window.prox.importProfiles();
    window.alert(result.message);
    note(result.message || 'Profile copy finished.');
    return;
  }
});

document.addEventListener('click', (event) => {
  if (event.target.closest('#menu')) return;
  hideMenu();
});

document.addEventListener('contextmenu', (event) => {
  const pad = event.target.closest('[data-sample]');
  if (!pad) return;
  event.preventDefault();
  const menu = document.getElementById('menu');
  const point = stagePoint(event);
  menu.className = 'menu';
  menu.style.left = `${point.x}px`;
  menu.style.top = `${point.y}px`;
  menu.innerHTML = `<button id="menu-choose" data-choose-sample="${pad.dataset.sample}">Choose file</button>`;
});

function hideMenu() {
  document.getElementById('menu').className = 'menu hidden';
}

async function toggleFx(which) {
  const fx = mixer().effects;
  if (!fx) return;
  if (which === 'megaphone') return send(cmd('SetMegaphoneEnabled', !fx.current.megaphone.is_enabled));
  if (which === 'robot') return send(cmd('SetRobotEnabled', !fx.current.robot.is_enabled));
  if (which === 'hardtune') return send(cmd('SetHardTuneEnabled', !fx.current.hard_tune.is_enabled));
  if (which === 'fx') return send(cmd('SetFXEnabled', !fx.is_enabled));
}

async function toggleProc(id) {
  const m = mixer();
  if (id === 'gate') return send(cmd('SetGateActive', !m.mic_status.noise_gate.enabled));
  if (id === 'comp') {
    const on = state.settings.compressorOn === false;
    state.settings = await window.prox.saveSettings({ ...state.settings, compressorOn: on });
    return send(cmd('SetCompressorThreshold', on ? (state.settings.savedCompressorThreshold ?? -18) : 0));
  }
  if (id === 'deess') {
    const on = !(state.settings.deesserOn !== false && m.levels.deess > 0);
    state.settings = await window.prox.saveSettings({ ...state.settings, deesserOn: on });
    return send(cmd('SetDeeser', on ? (state.settings.savedDeesser || 35) : 0));
  }
  if (id === 'eq') {
    const mini = isMini();
    const eq = mini ? m.mic_status.equaliser_mini : m.mic_status.equaliser;
    const command = mini ? 'SetEqMiniGain' : 'SetEqGain';
    const turningOn = state.settings.eqOn === false;
    if (!turningOn) {
      const saved = { ...((eq && eq.gain) || {}) };
      state.settings = await window.prox.saveSettings({
        ...state.settings,
        eqOn: false,
        ...(mini ? { savedMiniEq: saved } : { savedEq: saved }),
      });
      for (const band of Object.keys(saved)) {
        if (Number(saved[band]) !== 0) await send(cmd(command, [band, 0]));
      }
    } else {
      const saved = (mini ? state.settings.savedMiniEq : state.settings.savedEq) || {};
      state.settings = await window.prox.saveSettings({ ...state.settings, eqOn: true });
      for (const [band, gain] of Object.entries(saved)) {
        await send(cmd(command, [band, Number(gain) || 0]));
      }
    }
    paint();
    return;
  }
  if (id === 'agc') {
    state.notice = 'Requires the official GoXLR App. Utility has no Auto Gain command.';
    paint();
  }
}

async function runDeck(btn) {
  if (!btn || btn.action === 'none') return;
  const blocked = deckBlockedReason(btn);
  if (blocked) {
    state.notice = blocked;
    paint();
    return;
  }
  if (window.prox.log) window.prox.log(`deck ${btn.action} ${btn.label || ''}`);
  if (btn.action === 'mute-channel' || btn.action === 'toggle-mute') return toggleChannelMute(btn.channel);
  if (btn.action === 'cough') {
    const next = mixer().cough_button.state === 'Unmuted' ? 'MutedToAll' : 'Unmuted';
    return send(cmd('SetCoughMuteState', next));
  }
  if (btn.action === 'sample' && mixer().sampler) {
    if (!padHasSample(btn.bank, btn.pad)) {
      state.notice = 'Load a sound on that pad first.';
      paint();
      return;
    }
    lightPadNow(btn.bank, btn.pad);
    return playPad(btn.bank, btn.pad);
  }
  if (btn.action === 'record') {
    if (state.recording) {
      stopPadRecord();
      return;
    }
    return startPadRecord(btn.bank || 'A', btn.pad || 'TopRight');
  }
  if (btn.action === 'obs-record' || btn.action === 'streamdeck-plugin') {
    state.notice = deckBlockedReason(btn) || 'That optional action is ready.';
    paint();
    return;
  }
  if (btn.action === 'sample-stop') return clearSampler();
  if (btn.action === 'bank-next' && mixer().sampler) {
    const order = ['A', 'B', 'C'];
    const next = order[(order.indexOf(mixer().sampler.active_bank) + 1) % 3];
    const result = await send(cmd('SetActiveSamplerBank', next));
    if (!result || result.ok !== false) note(`Bank ${next} selected.`);
    return result;
  }
  if (btn.action === 'profile') {
    const names = listedProfiles();
    const name = btn.name && names.includes(btn.name) ? btn.name : names[0];
    if (!name) {
      state.notice = 'No profiles are available yet.';
      paint();
      return;
    }
    return send(cmd('LoadProfile', [name, false]));
  }
  if (btn.action === 'profile-step') {
    const names = listedProfiles();
    if (!names.length) {
      state.notice = 'No profiles are available yet.';
      paint();
      return;
    }
    const index = Math.max(0, names.indexOf(mixer().profile_name));
    const next = names[(index + (btn.dir || 1) + names.length) % names.length];
    if (next) return send(cmd('LoadProfile', [next, false]));
    return;
  }
  if (btn.action === 'page') { state.page = btn.page; paint(); return; }
  if (btn.action === 'fx' || btn.action === 'toggle-fx') return toggleFx(btn.which);
  if (btn.action === 'routing') return send(cmd('SetRouter', [btn.input, btn.output, true]));
  if (btn.action === 'fader-assign') {
    const result = await send(cmd('SetFader', [btn.fader, btn.channel]));
    if (!result || result.ok !== false) note(`Assigned fader ${btn.fader} to ${btn.channel}.`);
    return;
  }
  if (btn.action === 'hotkey') {
    const result = await window.prox.hotkey(btn.keys);
    note(result && result.ok === false ? (result.error || 'Hotkey was not sent.') : `Sent hotkey ${btn.keys}.`);
    return;
  }
  if (btn.action === 'open') {
    const result = await window.prox.openTarget(btn.target);
    note(result && result.ok === false ? (result.error || 'That link was not opened.') : 'Opened the link.');
    return;
  }
  if (btn.action === 'folder') {
    state.deckStack.push(state.deckPage);
    state.deckPage = Number(btn.page) || 0;
    paint();
    return;
  }
  if (btn.action === 'back') {
    state.deckPage = state.deckStack.pop() || 0;
    paint();
    return;
  }
  if (btn.action === 'multi') {
    for (const step of btn.steps || []) await runDeck(step);
    return;
  }
  if (btn.action === 'deck-profile') {
    state.deckDoc.activeProfile = btn.name;
    state.deckPage = 0;
    await window.prox.saveDeck(state.deckDoc);
    paint();
  }
}

function deckEditorHtml() {
  const keys = deck();
  const selected = keys[state.selectedKey] || { label: '', action: 'none' };
  const actions = [
    ['toggle-mute', 'Mute toggle'], ['cough', 'Cough'], ['sample', 'Sound'], ['sample-stop', 'Stop sounds'],
    ['bank-next', 'Next bank'], ['profile', 'Profile'], ['routing', 'Routing'], ['toggle-fx', 'Effects'],
    ['fader-assign', 'Fader assign'], ['hotkey', 'Hotkey'], ['open', 'Open'], ['folder', 'Folder'],
    ['back', 'Back'], ['multi', 'Multi-Action'], ['deck-profile', 'Deck profile'],
  ];
  return `<h2>Stream Deck</h2>
    <div class="deck-editor">
      <div>
        <p>Actions</p>
        ${actions.map(([action, label]) => `<button class="action-item" draggable="true" data-assign-action="${action}">${label}</button>`).join('')}
      </div>
      <div>
        <p>Keys</p>
        <div class="key-grid">${keys.map((key, i) => `<button data-edit-key="${i}">${key.label || i + 1}</button>`).join('')}</div>
      </div>
      <div>
        <p>Key ${state.selectedKey + 1}</p>
        <label>Title <input id="deck-title" value="${selected.label || ''}"></label>
        <label>Action <input id="deck-action" value="${selected.action || ''}"></label>
        <label>Icon <input id="deck-icon" value="${selected.icon || ''}"></label>
        <label>State <input id="deck-state" value="${selected.state || ''}"></label>
        <button id="deck-save-key">Save key</button>
      </div>
    </div>`;
}

document.addEventListener('change', async (event) => {
  if (event.target.id === 'take-control-on-start') {
    const saved = await window.prox.saveSettings({
      ...state.settings,
      takeControlOnStart: Boolean(event.target.checked),
    });
    if (saved && !saved.error) state.settings = saved;
    note(event.target.checked
      ? 'Pro X will ask before taking control the next time it starts.'
      : 'Pro X will start in official-app mode.');
    return;
  }
  if (event.target.id !== 'global-colour') return;
  const colour = event.target.value.replace('#', '').toUpperCase();
  const result = await send(cmd('SetGlobalColour', colour));
  if (!result || result.ok !== false) note(`Global colour set to ${colour}.`);
});

document.addEventListener('dragstart', (event) => {
  const item = event.target.closest('[data-assign-action]');
  if (!item) return;
  event.dataTransfer.setData('text/plain', item.dataset.assignAction);
});
document.addEventListener('dragover', (event) => {
  if (event.target.closest('[data-edit-key]')) event.preventDefault();
});
document.addEventListener('drop', async (event) => {
  const keyButton = event.target.closest('[data-edit-key]');
  if (!keyButton) return;
  event.preventDefault();
  const action = event.dataTransfer.getData('text/plain');
  const profile = deckProfile();
  if (!profile || !action) return;
  state.selectedKey = Number(keyButton.dataset.editKey);
  const key = profile.pages[state.deckPage].keys[state.selectedKey] || { label: action };
  key.action = action;
  profile.pages[state.deckPage].keys[state.selectedKey] = key;
  await window.prox.saveDeck(state.deckDoc);
  paint();
});

function showAsk(spec) {
  const ask = document.getElementById('ask');
  if (!ask || !spec) return;
  document.getElementById('ask-title').textContent = spec.title || 'GoXLR Pro X';
  document.getElementById('ask-message').textContent = spec.message || '';
  document.getElementById('ask-detail').textContent = spec.detail || '';
  const yes = document.getElementById('ask-yes');
  const no = document.getElementById('ask-no');
  yes.textContent = (spec.buttons && spec.buttons[0]) || 'OK';
  no.textContent = (spec.buttons && spec.buttons[1]) || 'Cancel';
  ask.classList.remove('hidden');
  yes.focus();
}

if (window.prox.onAsk) {
  window.prox.onAsk((spec) => showAsk(spec));
}
if (window.prox.askReady) window.prox.askReady();
document.getElementById('ask-yes').addEventListener('click', () => {
  document.getElementById('ask').classList.add('hidden');
  window.prox.answerAsk(0);
});
document.getElementById('ask-no').addEventListener('click', () => {
  document.getElementById('ask').classList.add('hidden');
  window.prox.answerAsk(1);
});

boot();
