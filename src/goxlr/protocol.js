'use strict';

/**
 * JSON shapes used by GoXLR Utility (goxlr-ipc DaemonRequest / GoXLRCommand).
 * Unit variants serialize as a bare string. Tuple variants serialize as
 * { "Name": value } or { "Name": [a, b, ...] }.
 */

function daemonRequest(name, payload) {
  if (payload === undefined) return name;
  return { [name]: payload };
}

function deviceCommand(serial, command) {
  return { Command: [serial, command] };
}

function unitCommand(name) {
  return name;
}

function tupleCommand(name, args) {
  if (!Array.isArray(args)) {
    return { [name]: args };
  }
  if (args.length === 1) return { [name]: args[0] };
  return { [name]: args };
}

const COMPRESSOR_RATIOS = [
  'Ratio1_0', 'Ratio1_1', 'Ratio1_2', 'Ratio1_4', 'Ratio1_6', 'Ratio1_8',
  'Ratio2_0', 'Ratio2_5', 'Ratio3_2', 'Ratio4_0', 'Ratio5_6', 'Ratio8_0',
  'Ratio16_0', 'Ratio32_0', 'Ratio64_0',
];

const GATE_TIMES = [];
for (let ms = 10; ms <= 200; ms += 10) GATE_TIMES.push(`Gate${ms}ms`);
for (let ms = 250; ms <= 1000; ms += 50) GATE_TIMES.push(`Gate${ms}ms`);
for (let ms = 1100; ms <= 2000; ms += 100) GATE_TIMES.push(`Gate${ms}ms`);

const COMP_ATTACK = [
  'Comp0ms', 'Comp2ms', 'Comp3ms', 'Comp4ms', 'Comp5ms', 'Comp6ms', 'Comp7ms',
  'Comp8ms', 'Comp9ms', 'Comp10ms', 'Comp12ms', 'Comp14ms', 'Comp16ms',
  'Comp18ms', 'Comp20ms', 'Comp23ms', 'Comp26ms', 'Comp30ms', 'Comp35ms', 'Comp40ms',
];

const COMP_RELEASE = [
  'Comp0ms', 'Comp15ms', 'Comp25ms', 'Comp35ms', 'Comp45ms', 'Comp55ms',
  'Comp65ms', 'Comp75ms', 'Comp85ms', 'Comp100ms', 'Comp115ms', 'Comp140ms',
  'Comp170ms', 'Comp230ms', 'Comp340ms', 'Comp680ms', 'Comp1000ms',
  'Comp1500ms', 'Comp2000ms', 'Comp3000ms',
];

function ratioIndex(value) {
  if (typeof value === 'number') return value;
  const idx = COMPRESSOR_RATIOS.indexOf(value);
  return idx >= 0 ? idx : 0;
}

function gateTimeIndex(value) {
  if (typeof value === 'number') return value;
  const idx = GATE_TIMES.indexOf(value);
  return idx >= 0 ? idx : 0;
}

module.exports = {
  daemonRequest,
  deviceCommand,
  unitCommand,
  tupleCommand,
  COMPRESSOR_RATIOS,
  GATE_TIMES,
  COMP_ATTACK,
  COMP_RELEASE,
  ratioIndex,
  gateTimeIndex,
  DEFAULT_PORT: 14564,
  DEFAULT_HOST: '127.0.0.1',
};
