'use strict';

const http = require('http');
const { daemonRequest, deviceCommand, tupleCommand, unitCommand, DEFAULT_HOST, DEFAULT_PORT } = require('./protocol');

function nodeRequest(url, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request({
      hostname: parsed.hostname,
      port: parsed.port,
      path: `${parsed.pathname}${parsed.search}`,
      method: options.method || 'GET',
      headers: options.headers || {},
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          text: async () => Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      const err = new Error('timed out');
      err.name = 'AbortError';
      reject(err);
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

class GoXLRClientError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'GoXLRClientError';
    this.details = details;
  }
}

class GoXLRClient {
  constructor(options = {}) {
    this.host = options.host || DEFAULT_HOST;
    this.port = options.port || DEFAULT_PORT;
    this.timeoutMs = options.timeoutMs || 2500;
    this.fetchImpl = options.fetchImpl || ((url, init) => nodeRequest(url, init || {}, this.timeoutMs));
  }

  get baseUrl() {
    return `http://${this.host}:${this.port}`;
  }

  get websocketUrl() {
    return `ws://${this.host}:${this.port}/api/websocket`;
  }

  async request(pathname, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${pathname}`, {
        ...options,
        signal: controller.signal,
      });
      const text = await response.text();
      let body = null;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch (err) {
          throw new GoXLRClientError('GoXLR Utility returned data that was not JSON.', { text, cause: err.message });
        }
      }
      return { ok: response.ok, status: response.status, body };
    } catch (err) {
      if (err instanceof GoXLRClientError) throw err;
      const reason = err.name === 'AbortError' ? 'timed out' : err.message;
      throw new GoXLRClientError(`Could not reach GoXLR Utility (${reason}).`, { cause: reason });
    } finally {
      clearTimeout(timer);
    }
  }

  unwrap(body) {
    if (body === 'Ok' || body === null) return body;
    if (body && typeof body === 'object' && body.Error) {
      throw new GoXLRClientError(String(body.Error), { response: body });
    }
    return body;
  }

  async command(request) {
    const { body } = await this.request('/api/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    return this.unwrap(body);
  }

  async ping() {
    return this.command('Ping');
  }

  async stopDaemon() {
    return this.command({ Daemon: 'StopDaemon' });
  }

  async getStatus() {
    const body = await this.command('GetStatus');
    if (!body || !body.Status) {
      throw new GoXLRClientError('GoXLR Utility did not return device status.', { response: body });
    }
    return body.Status;
  }

  async getDevices() {
    const { body } = await this.request('/api/get-devices', { method: 'GET' });
    if (!body || typeof body !== 'object' || !body.mixers) {
      throw new GoXLRClientError('GoXLR Utility device list was empty or invalid.', { response: body });
    }
    return body;
  }

  async getMicLevel(serial) {
    const body = await this.command(daemonRequest('GetMicLevel', serial));
    if (!body || typeof body.MicLevel !== 'number') {
      throw new GoXLRClientError('GoXLR Utility did not return a microphone level.', { response: body });
    }
    return body.MicLevel;
  }

  async send(serial, command) {
    return this.command(deviceCommand(serial, command));
  }

  setVolume(serial, channel, volume) {
    return this.send(serial, tupleCommand('SetVolume', [channel, clampByte(volume)]));
  }

  setFaderMute(serial, fader, muteState) {
    return this.send(serial, tupleCommand('SetFaderMuteState', [fader, muteState]));
  }

  setCoughMute(serial, muteState) {
    return this.send(serial, tupleCommand('SetCoughMuteState', muteState));
  }

  setRouter(serial, input, output, enabled) {
    return this.send(serial, tupleCommand('SetRouter', [input, output, Boolean(enabled)]));
  }

  setGateActive(serial, enabled) {
    return this.send(serial, tupleCommand('SetGateActive', Boolean(enabled)));
  }

  setGateThreshold(serial, value) {
    return this.send(serial, tupleCommand('SetGateThreshold', value));
  }

  setCompressorThreshold(serial, value) {
    return this.send(serial, tupleCommand('SetCompressorThreshold', value));
  }

  setCompressorRatio(serial, ratioIndex) {
    return this.send(serial, tupleCommand('SetCompressorRatio', ratioIndex));
  }

  setCompressorMakeup(serial, value) {
    return this.send(serial, tupleCommand('SetCompressorMakeupGain', value));
  }

  setDeesser(serial, value) {
    return this.send(serial, tupleCommand('SetDeeser', clampByte(value)));
  }

  setEqGain(serial, frequency, gain, mini) {
    const name = mini ? 'SetEqMiniGain' : 'SetEqGain';
    return this.send(serial, tupleCommand(name, [frequency, gain]));
  }

  setMicrophoneGain(serial, micType, gain) {
    return this.send(serial, tupleCommand('SetMicrophoneGain', [micType, gain]));
  }

  setActiveEffectPreset(serial, preset) {
    return this.send(serial, tupleCommand('SetActiveEffectPreset', preset));
  }

  loadEffectPreset(serial, name) {
    return this.send(serial, tupleCommand('LoadEffectPreset', name));
  }

  setReverbAmount(serial, amount) {
    return this.send(serial, tupleCommand('SetReverbAmount', clampByte(amount)));
  }

  setPitchAmount(serial, amount) {
    return this.send(serial, tupleCommand('SetPitchAmount', amount));
  }

  setEchoAmount(serial, amount) {
    return this.send(serial, tupleCommand('SetEchoAmount', clampByte(amount)));
  }

  setGenderAmount(serial, amount) {
    return this.send(serial, tupleCommand('SetGenderAmount', amount));
  }

  setMegaphoneEnabled(serial, enabled) {
    return this.send(serial, tupleCommand('SetMegaphoneEnabled', Boolean(enabled)));
  }

  setRobotEnabled(serial, enabled) {
    return this.send(serial, tupleCommand('SetRobotEnabled', Boolean(enabled)));
  }

  setHardTuneEnabled(serial, enabled) {
    return this.send(serial, tupleCommand('SetHardTuneEnabled', Boolean(enabled)));
  }

  setFxEnabled(serial, enabled) {
    return this.send(serial, tupleCommand('SetFXEnabled', Boolean(enabled)));
  }

  setActiveSamplerBank(serial, bank) {
    return this.send(serial, tupleCommand('SetActiveSamplerBank', bank));
  }

  playNextSample(serial, bank, button) {
    return this.send(serial, tupleCommand('PlayNextSample', [bank, button]));
  }

  stopSamplePlayback(serial, bank, button) {
    return this.send(serial, tupleCommand('StopSamplePlayback', [bank, button]));
  }

  clearSample(serial) {
    return this.send(serial, unitCommand('ClearSampleProcessError'));
  }

  loadProfile(serial, name, dryRun = false) {
    return this.send(serial, tupleCommand('LoadProfile', [name, Boolean(dryRun)]));
  }

  saveProfile(serial) {
    return this.send(serial, unitCommand('SaveProfile'));
  }

  saveProfileAs(serial, name) {
    return this.send(serial, tupleCommand('SaveProfileAs', name));
  }

  newProfile(serial, name) {
    return this.send(serial, tupleCommand('NewProfile', name));
  }

  setGlobalColour(serial, colour) {
    return this.send(serial, tupleCommand('SetGlobalColour', normalizeColour(colour)));
  }

  setFaderColours(serial, fader, colourOne, colourTwo) {
    return this.send(serial, tupleCommand('SetFaderColours', [fader, normalizeColour(colourOne), normalizeColour(colourTwo)]));
  }

  setAnimationMode(serial, mode) {
    return this.send(serial, tupleCommand('SetAnimationMode', mode));
  }

  setButtonColours(serial, button, colourOne, colourTwo) {
    return this.send(serial, tupleCommand('SetButtonColours', [button, normalizeColour(colourOne), colourTwo ? normalizeColour(colourTwo) : null]));
  }
}

function clampByte(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function normalizeColour(value) {
  return String(value || '000000').replace('#', '').toUpperCase();
}

module.exports = { GoXLRClient, GoXLRClientError, clampByte, normalizeColour };
