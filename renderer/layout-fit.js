'use strict';

/* Fit the home layout to the window's content area.
 * Landscape keeps the same arrangement and stretches it edge to edge.
 * A tall window stacks the panels so the skin fills the height. */

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function mapPoint(x, y, from, to) {
  const sx = to[2] / from[2];
  const sy = to[3] / from[3];
  return [to[0] + (x - from[0]) * sx, to[1] + (y - from[1]) * sy, sx, sy];
}

function mapBox(box, from, to) {
  const [x, y, sx, sy] = mapPoint(box[0], box[1], from, to);
  return [x, y, box[2] * sx, box[3] * sy];
}

function mapKnob(spec, from, to) {
  const [cx, cy, sx, sy] = mapPoint(spec.cx, spec.cy, from, to);
  const scale = Math.min(sx, sy);
  return { ...spec, cx, cy, r: spec.r * scale };
}

function stretch(base, width, height) {
  const L = clone(base);
  L.width = width;
  L.height = height;
  const fromX0 = 16;
  const fromX1 = 1656;
  const fromY0 = 8;
  const fromY1 = 924;
  const to = [4, 2, width - 8, height - 4];
  const from = [fromX0, fromY0, fromX1 - fromX0, fromY1 - fromY0];
  const box = (rect) => mapBox(rect, from, to);
  L.nav = Object.fromEntries(Object.entries(base.nav).map(([key, rect]) => [key, box(rect)]));
  L.device = box(base.device);
  L.profiles = base.profiles.map((row) => [row[0], ...box(row.slice(1))]);
  L.profileAdd = box(base.profileAdd);
  L.profileExport = box(base.profileExport);
  L.channels = Object.fromEntries(Object.entries(base.channels).map(([key, rect]) => [key, box(rect)]));
  L.mutes = Object.fromEntries(Object.entries(base.mutes).map(([key, rect]) => [key, box(rect)]));
  L.faders = {};
  Object.entries(base.faders).forEach(([key, spec]) => {
    const track = box(spec.track);
    const cap = box(spec.cap);
    cap[3] = spec.cap[3] * Math.min(to[2] / from[2], to[3] / from[3]);
    L.faders[key] = {
      ...spec,
      track,
      cap,
      leds: spec.leds.map((rect) => box(rect)),
    };
  });
  L.knobs = Object.fromEntries(Object.entries(base.knobs).map(([key, spec]) => [key, mapKnob(spec, from, to)]));
  L.presets = Object.fromEntries(Object.entries(base.presets).map(([key, rect]) => [key, box(rect)]));
  L.fx = Object.fromEntries(Object.entries(base.fx).map(([key, rect]) => [key, box(rect)]));
  L.banks = Object.fromEntries(Object.entries(base.banks).map(([key, rect]) => [key, box(rect)]));
  L.pads = Object.fromEntries(Object.entries(base.pads).map(([key, rect]) => [key, box(rect)]));
  L.padArt = Object.fromEntries(Object.entries(base.padArt || {}).map(([key, rect]) => [key, box(rect)]));
  L.clear = box(base.clear);
  L.cough = box(base.cough);
  L.deckToggle = box(base.deckToggle);
  L.deckToggleArt = box(base.deckToggleArt);
  L.deckModel = box(base.deckModel);
  L.deckKeys = base.deckKeys.map((rect) => box(rect));
  L.deckDetect = box(base.deckDetect);
  L.deckEdit = box(base.deckEdit);
  L.proc = Object.fromEntries(Object.entries(base.proc).map(([key, rect]) => [key, box(rect)]));
  L.toggles = Object.fromEntries(Object.entries(base.toggles).map(([key, rect]) => [key, box(rect)]));
  L.meters = Object.fromEntries(Object.entries(base.meters).map(([key, rect]) => [key, box(rect)]));
  L.meterArt = { ...L.meters };
  L.routeCols = base.routeCols.map(([name, x, w]) => {
    const mapped = box([x, 708, w, 20]);
    return [name, mapped[0], mapped[2]];
  });
  L.routeRows = base.routeRows.map(([name, y, h]) => {
    const mapped = box([36, y, 180, h]);
    return [name, mapped[1], mapped[3]];
  });
  L.window = {};
  L.drag = [0, 0, width, 0];
  L.panels = {
    profiles: box([16, 118, 294, 470]),
    device: L.device,
    deck: box([1278, 118, 378, 470]),
    routing: box([16, 668, 760, 256]),
    processing: box([790, 668, 400, 256]),
    levels: box([1206, 668, 450, 256]),
  };
  const mic = L.faders.Mic;
  L.trackTop = mic.track[1];
  L.trackBottom = mic.track[1] + mic.track[3];
  L.sections = {
    mixer: box([700, 568, 80, 16]),
    sampler: box([930, 568, 90, 16]),
  };
  L.deviceTitle = [L.device[0], L.device[1] + 8, L.device[2], 36];
  L.profileTitle = [L.panels.profiles[0] + 16, L.panels.profiles[1] + 12, 160, 28];
  L.deckTitle = [L.panels.deck[0] + 16, L.panels.deck[1] + 12, 220, 28];
  L.routeTitle = [L.panels.routing[0] + 16, L.panels.routing[1] + 8, 180, 22];
  L.procTitle = [L.panels.processing[0] + 16, L.panels.processing[1] + 8, 200, 22];
  L.levelTitle = [L.panels.levels[0] + 16, L.panels.levels[1] + 6, 180, 22];
  L.routeHeadY = box([36, 708, 80, 20])[1];
  L.stacked = false;
  return L;
}

function stack(base, width, height) {
  const L = clone(base);
  L.width = width;
  L.height = height;
  const m = 4;
  const gap = 8;
  const navH = 64;
  const navY = 4;
  const pages = Object.keys(base.nav);
  const navW = (width - m * 2 - gap * (pages.length - 1)) / pages.length;
  L.nav = {};
  pages.forEach((page, index) => {
    L.nav[page] = [m + index * (navW + gap), navY, navW, navH];
  });
  const top = navY + navH + gap;
  const usable = height - top - m;
  const parts = [
    ['profiles', 0.15],
    ['device', 0.32],
    ['deck', 0.16],
    ['routing', 0.12],
    ['processing', 0.11],
    ['levels', 0.14],
  ];
  const gaps = gap * (parts.length - 1);
  let y = top;
  const panels = {};
  parts.forEach(([name, share], index) => {
    const h = (usable - gaps) * share;
    panels[name] = [m, y, width - m * 2, h];
    y += h + (index === parts.length - 1 ? 0 : gap);
  });
  const last = panels.levels;
  last[3] = height - m - last[1];
  L.panels = panels;
  L.device = panels.device;
  const sources = {
    profiles: [16, 118, 294, 470],
    device: base.device,
    deck: [1278, 118, 378, 470],
    routing: [16, 668, 760, 256],
    processing: [790, 668, 400, 256],
    levels: [1206, 668, 450, 256],
  };
  L.profiles = base.profiles.map((row) => [row[0], ...mapBox(row.slice(1), sources.profiles, panels.profiles)]);
  L.profileAdd = mapBox(base.profileAdd, sources.profiles, panels.profiles);
  L.profileExport = mapBox(base.profileExport, sources.profiles, panels.profiles);
  L.channels = Object.fromEntries(Object.entries(base.channels).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.mutes = Object.fromEntries(Object.entries(base.mutes).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.faders = {};
  Object.entries(base.faders).forEach(([key, spec]) => {
    const sx = panels.device[2] / sources.device[2];
    const sy = panels.device[3] / sources.device[3];
    const cap = mapBox(spec.cap, sources.device, panels.device);
    cap[3] = spec.cap[3] * Math.min(sx, sy);
    L.faders[key] = {
      ...spec,
      track: mapBox(spec.track, sources.device, panels.device),
      cap,
      leds: spec.leds.map((rect) => mapBox(rect, sources.device, panels.device)),
    };
  });
  L.knobs = Object.fromEntries(Object.entries(base.knobs).map(([key, spec]) => [key, mapKnob(spec, sources.device, panels.device)]));
  L.presets = Object.fromEntries(Object.entries(base.presets).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.fx = Object.fromEntries(Object.entries(base.fx).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.banks = Object.fromEntries(Object.entries(base.banks).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.pads = Object.fromEntries(Object.entries(base.pads).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.padArt = Object.fromEntries(Object.entries(base.padArt || {}).map(([key, rect]) => [key, mapBox(rect, sources.device, panels.device)]));
  L.clear = mapBox(base.clear, sources.device, panels.device);
  L.cough = mapBox(base.cough, sources.device, panels.device);
  L.deckToggle = mapBox(base.deckToggle, sources.deck, panels.deck);
  L.deckToggleArt = mapBox(base.deckToggleArt, sources.deck, panels.deck);
  L.deckModel = mapBox(base.deckModel, sources.deck, panels.deck);
  L.deckKeys = base.deckKeys.map((rect) => mapBox(rect, sources.deck, panels.deck));
  L.deckDetect = mapBox(base.deckDetect, sources.deck, panels.deck);
  L.deckEdit = mapBox(base.deckEdit, sources.deck, panels.deck);
  L.proc = Object.fromEntries(Object.entries(base.proc).map(([key, rect]) => [key, mapBox(rect, sources.processing, panels.processing)]));
  L.toggles = Object.fromEntries(Object.entries(base.toggles).map(([key, rect]) => [key, mapBox(rect, sources.processing, panels.processing)]));
  L.meters = Object.fromEntries(Object.entries(base.meters).map(([key, rect]) => [key, mapBox(rect, sources.levels, panels.levels)]));
  L.meterArt = { ...L.meters };
  L.routeCols = base.routeCols.map(([name, x, w]) => {
    const mapped = mapBox([x, 708, w, 20], sources.routing, panels.routing);
    return [name, mapped[0], mapped[2]];
  });
  L.routeRows = base.routeRows.map(([name, y, h]) => {
    const mapped = mapBox([36, y, 180, h], sources.routing, panels.routing);
    return [name, mapped[1], mapped[3]];
  });
  L.window = {};
  L.drag = [0, 0, width, 0];
  const mic = L.faders.Mic;
  L.trackTop = mic.track[1];
  L.trackBottom = mic.track[1] + mic.track[3];
  L.sections = {
    mixer: mapBox([700, 568, 80, 16], sources.device, panels.device),
    sampler: mapBox([930, 568, 90, 16], sources.device, panels.device),
  };
  L.deviceTitle = [panels.device[0], panels.device[1] + 6, panels.device[2], 32];
  L.profileTitle = [panels.profiles[0] + 16, panels.profiles[1] + 10, 180, 26];
  L.deckTitle = [panels.deck[0] + 16, panels.deck[1] + 10, 260, 26];
  L.routeTitle = [panels.routing[0] + 16, panels.routing[1] + 8, 220, 22];
  L.procTitle = [panels.processing[0] + 16, panels.processing[1] + 8, 220, 22];
  L.levelTitle = [panels.levels[0] + 16, panels.levels[1] + 6, 180, 22];
  L.routeHeadY = mapBox([36, 708, 80, 20], sources.routing, panels.routing)[1];
  L.stacked = true;
  return L;
}

function fitLayout(base, width, height) {
  const designW = Math.max(320, width);
  const designH = Math.max(240, height);
  if (designH / designW > 0.9) return stack(base, designW, designH);
  return stretch(base, designW, designH);
}

if (typeof window !== 'undefined') window.fitLayout = fitLayout;
if (typeof module !== 'undefined') module.exports = { fitLayout };
