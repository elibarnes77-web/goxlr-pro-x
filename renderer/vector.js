'use strict';

const VX_NAV = [
  ['home', 'Home', '<path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"/>'],
  ['mixer', 'Mixer', '<path d="M6 4v16M12 4v16M18 4v16"/><circle cx="6" cy="9" r="1.6" fill="currentColor"/><circle cx="12" cy="14" r="1.6" fill="currentColor"/><circle cx="18" cy="8" r="1.6" fill="currentColor"/>'],
  ['routing', 'Routing', '<path d="M4 7h10M14 7l-2-2M14 7l-2 2M20 17H10M10 17l2-2M10 17l2 2"/>'],
  ['effects', 'Effects', '<path d="M3 12h3l2-5 3 10 2-5h8"/>'],
  ['sampler', 'Sampler', '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>'],
  ['deck', 'Stream Deck', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h2M11 9h2M15 9h2M7 13h2M11 13h2M15 13h2"/>'],
  ['lighting', 'Lighting', '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>'],
  ['profiles', 'Profiles', '<path d="M12 4 4 8l8 4 8-4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>'],
  ['settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M4.8 7.2l1.6 1.6M17.6 15.2l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.8 16.8l1.6-1.6M17.6 8.8l1.6-1.6"/>'],
];

const VX_PROFILE_ICON = {
  Default: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 13h5"/>',
  Streaming: '<path d="M5 12a7 7 0 0 1 14 0"/><path d="M8 12a4 4 0 0 1 8 0"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  Gaming: '<rect x="3" y="8" width="18" height="10" rx="3"/><path d="M8 13h-2M7 12v2M16 12.5h.01M18 14h.01"/>',
  Recording: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/>',
  Podcast: '<path d="M12 3a4 4 0 0 1 4 4v4a4 4 0 0 1-8 0V7a4 4 0 0 1 4-4z"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/>',
  Music: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>',
  Custom: '<circle cx="12" cy="8" r="3"/><path d="M5 19a7 7 0 0 1 14 0"/>',
};

const VX_CHAN_ICON = {
  Mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/>',
  Music: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>',
  Chat: '<path d="M5 6h14v9H9l-4 3z"/>',
  Game: '<rect x="3" y="8" width="18" height="10" rx="3"/><path d="M8 13H6M7 12v2"/>',
  System: '<circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/>',
};

const VX_ROUTE_ICON = {
  Microphone: VX_CHAN_ICON.Mic,
  Music: VX_CHAN_ICON.Music,
  Chat: VX_CHAN_ICON.Chat,
  Game: VX_CHAN_ICON.Game,
  System: VX_CHAN_ICON.System,
  Samples: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
};

const VX_DECK_ICON = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3"/><path d="M5 5l14 14"/>',
  mute: '<path d="M4 10v4h3l4 3V7L7 10H4z"/><path d="M16 9l5 6M21 9l-5 6"/>',
  chat: '<path d="M5 6h14v9H9l-4 3z"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>',
  game: '<rect x="3" y="8" width="18" height="10" rx="3"/><path d="M8 13H6M7 12v2M16 12.5h.01M18 14h.01"/>',
  layers: '<path d="M12 4 4 8l8 4 8-4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>',
  play: '<path d="M8 6v12l10-6z"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1"/>',
  rec: '<circle cx="12" cy="12" r="6"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 19a7 7 0 0 1 14 0"/>',
  sys: '<circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  fx: '<path d="M3 12h3l2-5 3 10 2-5h8"/>',
  folder: '<path d="M3 7h6l2 2h10v10H3z"/>',
  multi: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  back: '<path d="M15 6 9 12l6 6"/>',
  route: '<path d="M4 7h10M14 7l-2-2M14 7l-2 2M20 17H10M10 17l2-2M10 17l2 2"/>',
  key: '<circle cx="8" cy="12" r="3"/><path d="M11 12h9v3M17 12v3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  fader: '<path d="M8 4v16M16 4v16"/><rect x="5" y="9" width="6" height="4" rx="1"/><rect x="13" y="13" width="6" height="4" rx="1"/>',
  dot: '<circle cx="12" cy="12" r="3"/>',
};

function deckIconName(btn) {
  if (!btn) return 'dot';
  if (btn.icon && VX_DECK_ICON[btn.icon]) return btn.icon;
  const label = String(btn.label || '').toLowerCase();
  const action = String(btn.action || '');
  if (label.includes('cough')) return 'mute';
  if (label.includes('mic')) return 'mic';
  if (label.includes('chat')) return 'chat';
  if (label.includes('music')) return 'music';
  if (label.includes('game')) return 'game';
  if (label.includes('bank') || action === 'bank-next') return 'layers';
  if (label.includes('intro') || label.includes('play') || action === 'sample') return label.includes('record') || label.includes('rec') ? 'rec' : 'play';
  if (label.includes('stop') || action === 'sample-stop') return 'stop';
  if (label.includes('record') || label.includes('rec')) return 'rec';
  if (label.includes('profile') || action === 'profile' || action === 'profile-step') return 'user';
  if (label.includes('system') || label.includes('sys')) return 'sys';
  if (label.includes('light') || label.includes('sun')) return 'sun';
  if (label.includes('fx') || action === 'fx' || action === 'toggle-fx') return 'fx';
  if (label.includes('folder') || action === 'folder') return 'folder';
  if (label.includes('multi') || action === 'multi') return 'multi';
  if (action === 'cough') return 'mute';
  if (action === 'toggle-mute' || action === 'mute-channel') return 'mic';
  return 'dot';
}

function deckFaceHtml(btn) {
  const label = btn && btn.label ? String(btn.label) : '';
  const safe = label.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  return `${vxSvg(VX_DECK_ICON[deckIconName(btn)])}<span>${safe}</span>`;
}

window.deckFaceHtml = deckFaceHtml;

function vxSvg(body) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

function vxPlace(el, box) {
  el.style.left = `${box[0]}px`;
  el.style.top = `${box[1]}px`;
  el.style.width = `${box[2]}px`;
  el.style.height = `${box[3]}px`;
}

function vxEl(cls, box, html) {
  const el = document.createElement('div');
  el.className = `vx ${cls}`;
  if (box) vxPlace(el, box);
  if (html) el.innerHTML = html;
  return el;
}

function buildVectorChrome(root, layout) {
  root.innerHTML = '';
  root.dataset.vector = '1';
  const panels = layout.panels || {
    profiles: [16, 118, 294, 470],
    deck: [1278, 118, 378, 470],
    routing: [16, 668, 760, 256],
    processing: [790, 668, 400, 256],
    levels: [1206, 668, 450, 256],
  };

  VX_NAV.forEach(([page, label, icon]) => {
    const box = layout.nav[page];
    const item = vxEl('vx-nav', box, `${vxSvg(icon)}<span>${label}</span>`);
    item.dataset.navArt = page;
    root.appendChild(item);
  });

  root.appendChild(vxEl('vx-panel', panels.profiles));
  root.appendChild(vxEl('', layout.profileTitle || [36, 138, 180, 28], '<h3>Profiles</h3>'));
  root.appendChild(vxEl('vx-mini-btn', layout.profileAdd, '+'));
  root.appendChild(vxEl('vx-mini-btn', layout.profileExport, '⇪'));

  const device = layout.device;
  root.appendChild(vxEl('vx-bloom', [device[0] - 36, device[1] - 18, device[2] + 72, device[3] + 48]));
  root.appendChild(vxEl('vx-device', device));
  root.appendChild(vxEl('vx-device-title', layout.deviceTitle || [620, 128, 320, 36], 'GO<span class="x">X</span>LR <span class="pro">PRO</span> <span class="x">X</span>'));

  HOME_CHANNELS.forEach((channel) => {
    const chan = vxEl('vx-chan', layout.channels[channel], `${vxSvg(VX_CHAN_ICON[channel])}<span>${channel}</span>`);
    chan.dataset.chanArt = channel;
    root.appendChild(chan);
    root.appendChild(vxEl('vx-track', layout.faders[channel].track));
    layout.faders[channel].leds.forEach((rect, i) => {
      const led = vxEl('vx-led', rect);
      led.dataset.ledArt = `${channel}:${i}`;
      for (let n = 0; n < 16; n += 1) led.appendChild(document.createElement('i'));
      root.appendChild(led);
    });
    const mute = vxEl('vx-mute', layout.mutes[channel], vxSvg('<path d="M4 10v4h3l4 3V7L7 10H4z"/><path d="M16 9l5 6M21 9l-5 6"/>'));
    mute.dataset.muteArt = channel;
    root.appendChild(mute);
  });

  Object.entries(layout.knobs).forEach(([key, spec]) => {
    const label = vxEl('vx-knob-label', [spec.cx - 40, spec.cy + spec.r + 4, 80, 16], key[0].toUpperCase() + key.slice(1));
    root.appendChild(label);
  });

  Object.entries(layout.presets).forEach(([preset, box]) => {
    const el = vxEl('vx-preset', box, preset.replace('Preset', ''));
    el.dataset.presetArt = preset;
    root.appendChild(el);
  });
  const fxLabel = { megaphone: 'Megaphone', robot: 'Robot', hardtune: 'Hardtune', fx: 'FX' };
  Object.entries(layout.fx).forEach(([which, box]) => {
    const el = vxEl('vx-fx', box, fxLabel[which]);
    el.dataset.fxArt = which;
    root.appendChild(el);
  });
  Object.entries(layout.banks).forEach(([bank, box]) => {
    const el = vxEl('vx-bank', box, bank);
    el.dataset.bankArt = bank;
    root.appendChild(el);
  });
  Object.entries(layout.padArt).forEach(([pad, box]) => {
    const el = vxEl('vx-pad', box, '');
    el.dataset.padArt = pad;
    root.appendChild(el);
  });
  root.appendChild(vxEl('vx-clear', layout.clear, 'Clear'));
  root.appendChild(vxEl('vx-cough', layout.cough, vxSvg('<path d="M4 10v4h3l4 3V7L7 10H4z"/><path d="M15 9c2 1 2 5 0 6M18 7c3 2 3 8 0 10"/>')));
  root.appendChild(vxEl('vx-section', (layout.sections && layout.sections.mixer) || [700, 568, 80, 16], 'MIXER'));
  root.appendChild(vxEl('vx-section', (layout.sections && layout.sections.sampler) || [930, 568, 90, 16], 'SAMPLER'));

  root.appendChild(vxEl('vx-panel', panels.deck));
  root.appendChild(vxEl('', layout.deckTitle || [1298, 138, 220, 28], '<h3>Stream Deck Control</h3>'));
  const toggle = vxEl('vx-toggle on', layout.deckToggleArt, '<i></i>');
  toggle.dataset.deckToggleArt = '1';
  root.appendChild(toggle);
  const model = vxEl('vx-model', layout.deckModel, 'Stream Deck (All Models)');
  model.dataset.deckModel = '1';
  root.appendChild(model);
  layout.deckKeys.forEach((box) => root.appendChild(vxEl('vx-deck-key', box)));
  root.appendChild(vxEl('vx-deck-btn', layout.deckDetect, 'Auto Detect'));
  root.appendChild(vxEl('vx-deck-btn', layout.deckEdit, 'Edit Layout'));

  root.appendChild(vxEl('vx-panel', panels.routing));
  root.appendChild(vxEl('', layout.routeTitle || [36, 680, 180, 24], '<h3>Routing Matrix</h3>'));
  const routeHeadY = (layout.routeHeadY || 708) - 16;
  layout.routeCols.forEach(([input, x, w]) => {
    const name = input === 'Microphone' ? 'Mic' : input;
    const head = vxEl('vx-route-head', [x, routeHeadY, w, 36], `${vxSvg(VX_ROUTE_ICON[input] || VX_ROUTE_ICON.Samples)}<span>${name}</span>`);
    head.dataset.routeHead = input;
    root.appendChild(head);
  });
  const rowNames = { Headphones: 'Headphones', BroadcastMix: 'Broadcast Mix', StreamMix2: 'Stream Mix', LineOut: 'Line Out', ChatMic: 'Chat Mic' };
  const labelX = ((layout.panels && layout.panels.routing && layout.panels.routing[0]) || 16) + 18;
  layout.routeRows.forEach(([output, y, h]) => {
    root.appendChild(vxEl('vx-route-label', [labelX, y, 180, h], rowNames[output] || output));
  });

  root.appendChild(vxEl('vx-panel', panels.processing));
  root.appendChild(vxEl('', layout.procTitle || [810, 680, 200, 24], '<h3>Audio Processing</h3>'));
  const procNames = { gate: 'Noise Gate', comp: 'Compressor', deess: 'De-Esser', eq: 'EQ', agc: 'Auto Gain' };
  Object.entries(layout.proc).forEach(([id, box]) => {
    root.appendChild(vxEl('vx-route-label', [box[0] + 28, box[1], 200, box[3]], procNames[id]));
    const toggleEl = vxEl(id === 'agc' ? 'vx-toggle disabled' : 'vx-toggle on', layout.toggles[id], '<i></i>');
    toggleEl.dataset.toggleArt = id;
    if (id === 'agc') toggleEl.title = 'Requires the official GoXLR App';
    root.appendChild(toggleEl);
  });

  root.appendChild(vxEl('vx-panel', panels.levels));
  root.appendChild(vxEl('', layout.levelTitle || [1226, 678, 180, 22], '<h3>Live Levels</h3>'));
  HOME_CHANNELS.forEach((channel) => {
    const frame = layout.meters[channel];
    const meter = vxEl('vx-meter', frame);
    meter.dataset.meterArt = channel;
    const segs = document.createElement('div');
    segs.className = 'vx-meter-segs';
    segs.dataset.meterSegs = channel;
    for (let n = 0; n < 12; n += 1) segs.appendChild(document.createElement('i'));
    meter.appendChild(segs);
    root.appendChild(meter);
    root.appendChild(vxEl('vx-meter-label', [frame[0] - 8, frame[1] + frame[3] + 2, frame[2] + 16, 16], channel));
  });
}

function paintVectorChrome(layout, view) {
  const root = document.getElementById('skin');
  if (!root || root.dataset.vector !== '1') return;
  root.querySelectorAll('[data-nav-art]').forEach((el) => {
    el.classList.toggle('on', el.dataset.navArt === view.page);
  });
  root.querySelectorAll('[data-chan-art]').forEach((el) => {
    el.classList.toggle('muted', Boolean(view.muted && view.muted[el.dataset.chanArt]));
  });
  root.querySelectorAll('[data-mute-art]').forEach((el) => {
    el.classList.toggle('on', Boolean(view.muted && view.muted[el.dataset.muteArt]));
  });
  const cough = root.querySelector('.vx-cough');
  if (cough) cough.classList.toggle('on', Boolean(view.cough));
  root.querySelectorAll('[data-preset-art]').forEach((el) => {
    el.classList.toggle('on', el.dataset.presetArt === view.preset);
  });
  root.querySelectorAll('[data-bank-art]').forEach((el) => {
    el.classList.toggle('on', el.dataset.bankArt === view.bank);
  });
  root.querySelectorAll('[data-fx-art]').forEach((el) => {
    el.classList.toggle('on', Boolean(view.fx && view.fx[el.dataset.fxArt]));
  });
  root.querySelectorAll('[data-toggle-art]').forEach((el) => {
    if (el.dataset.toggleArt === 'agc') {
      el.classList.remove('on');
      el.classList.add('disabled');
    } else {
      el.classList.toggle('on', Boolean(view.proc && view.proc[el.dataset.toggleArt]));
    }
  });
  const deckToggle = root.querySelector('[data-deck-toggle-art]');
  if (deckToggle) deckToggle.classList.toggle('on', view.deckEnabled !== false);
  const deckModel = root.querySelector('[data-deck-model]');
  if (deckModel && view.deckModelLabel) deckModel.textContent = view.deckModelLabel;

  root.querySelectorAll('[data-led-art]').forEach((led) => {
    const [channel] = led.dataset.ledArt.split(':');
    const vol = view.volumes ? view.volumes[channel] : 0;
    const muted = view.muted && view.muted[channel];
    const lit = muted ? 0 : Math.round((Math.max(0, Math.min(255, vol)) / 255) * 16);
    [...led.children].forEach((seg, index) => seg.classList.toggle('on', index < lit));
  });

  root.querySelectorAll('.vx-check').forEach((el) => el.remove());
  if (view.router) {
    layout.routeRows.forEach(([output, y, h]) => {
      layout.routeCols.forEach(([input, x, w]) => {
        if (!(view.router[input] && view.router[input][output])) return;
        const size = 16;
        const mark = vxEl('vx-check', [x + (w - size) / 2, y + (h - size) / 2, size, size], vxSvg('<path d="M5 12.5 9.5 17 19 7"/>'));
        mark.dataset.routeCheck = `${input}:${output}`;
        root.appendChild(mark);
      });
    });
  }
}

window.buildVectorChrome = buildVectorChrome;
window.paintVectorChrome = paintVectorChrome;
