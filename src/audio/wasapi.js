'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHANNELS = ['System', 'Game', 'Chat', 'Music', 'Sample', 'Broadcast', 'Mic'];

function helperPath() {
  const names = ['goxlr-wasapi-v11.exe'];
  const dirs = [];
  if (process.env.PORTABLE_EXECUTABLE_DIR) dirs.push(process.env.PORTABLE_EXECUTABLE_DIR);
  if (process.env.PORTABLE_EXECUTABLE_FILE) dirs.push(path.dirname(process.env.PORTABLE_EXECUTABLE_FILE));
  dirs.push(path.dirname(process.execPath || ''));
  for (const dir of dirs) {
    for (const name of names) {
      const beside = path.join(dir, name);
      if (dir && fs.existsSync(beside)) return beside;
    }
  }
  for (const name of names) {
    const packed = path.join(__dirname, '..', '..', 'assets', 'native', name);
    const unpacked = packed.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);
    if (fs.existsSync(unpacked)) return unpacked;
    if (fs.existsSync(packed)) return packed;
  }
  return null;
}

class WasapiBridge {
  constructor(options = {}) {
    this.log = options.log || (() => {});
    this.child = null;
    this.latest = { peaks: {}, volumes: {}, mutes: {}, source: 'none' };
    this.sim = null;
    this.buffer = '';
    this.restarts = 0;
    this.stopped = false;
  }

  start() {
    if (process.env.GOXLR_PROX_AUDIO_SIM) {
      this.sim = this.readSim();
      this.latest = { ...this.sim, source: 'sim' };
      this.log('audio sim started');
      this.timer = setInterval(() => {
        this.sim = this.readSim();
        this.latest = { ...this.sim, source: 'sim' };
      }, 33);
      return;
    }
    if (process.platform !== 'win32') {
      this.log('wasapi helper skipped: not Windows');
      return;
    }
    const exe = helperPath();
    if (!exe) {
      this.log('wasapi helper missing');
      return;
    }
    try {
      this.child = spawn(exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (err) {
      this.log(`wasapi helper failed ${err.message}`);
      this.child = null;
      return;
    }
    this.child.stdin.on('error', (err) => this.log(`wasapi stdin error ${err.message}`));
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => this.onData(chunk));
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (chunk) => this.log(`wasapi ${String(chunk).trim()}`));
    this.child.on('error', (err) => this.log(`wasapi helper error ${err.message}`));
    this.child.on('exit', (code) => {
      this.log(`wasapi helper exited ${code}`);
      this.child = null;
      if (this.stopped) return;
      this.restarts += 1;
      if (this.restarts > 5) {
        this.log('wasapi helper restart limit reached');
        return;
      }
      const delay = Math.min(8000, 400 * (2 ** (this.restarts - 1)));
      setTimeout(() => {
        if (!this.stopped && !this.child) this.start();
      }, delay);
    });
    this.log(`wasapi helper started ${exe}`);
  }

  readSim() {
    try {
      const raw = JSON.parse(fs.readFileSync(process.env.GOXLR_PROX_AUDIO_SIM, 'utf8'));
      return {
        peaks: raw.peaks || {},
        volumes: raw.volumes || {},
        mutes: raw.mutes || {},
      };
    } catch (err) {
      return { peaks: {}, volumes: {}, mutes: {} };
    }
  }

  onData(chunk) {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg;
      try { msg = JSON.parse(line); } catch (err) { continue; }
      if (msg.type === 'hello') {
        this.log(`wasapi endpoints ${msg.count}`);
        for (const channel of CHANNELS) {
          if (msg[channel]) this.log(`wasapi endpoint ${channel} ${msg[channel]}`);
        }
      }
      if (msg.type !== 'levels') continue;
      const peaks = {};
      const volumes = {};
      const mutes = {};
      for (const channel of CHANNELS) {
        if (!msg[channel]) continue;
        peaks[channel] = msg[channel].peak;
        volumes[channel] = msg[channel].volume;
        mutes[channel] = Boolean(msg[channel].mute);
      }
      this.latest = { peaks, volumes, mutes, source: msg.source || 'wasapi' };
    }
  }

  snapshot() {
    return this.latest;
  }

  setVolume(channel, scalar) {
    const value = Math.max(0, Math.min(1, Number(scalar) || 0));
    if (this.sim) {
      this.writeSim((sim) => {
        sim.volumes[channel] = value;
      });
      return true;
    }
    if (!this.child || !this.child.stdin.writable) return false;
    try {
      this.child.stdin.write(`set ${channel} ${value.toFixed(4)}\n`);
    } catch (err) {
      this.log(`wasapi stdin error ${err.message}`);
      return false;
    }
    return true;
  }

  setMute(channel, muted) {
    if (this.sim) {
      this.writeSim((sim) => {
        sim.mutes[channel] = Boolean(muted);
      });
      return true;
    }
    if (!this.child || !this.child.stdin.writable) return false;
    try {
      this.child.stdin.write(`mute ${channel} ${muted ? 1 : 0}\n`);
    } catch (err) {
      this.log(`wasapi stdin error ${err.message}`);
      return false;
    }
    return true;
  }

  writeSim(mutator) {
    const sim = this.readSim();
    mutator(sim);
    fs.writeFileSync(process.env.GOXLR_PROX_AUDIO_SIM, JSON.stringify(sim));
    this.latest = { ...sim, source: 'sim' };
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.child) this.child.kill();
    this.child = null;
  }
}

module.exports = { WasapiBridge, CHANNELS, helperPath };
