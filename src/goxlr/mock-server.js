'use strict';

const http = require('http');
const { WebSocketServer } = require('ws');
const { createStatus } = require('./demo-state');
const { utilityEffectPercent, applyGenderAmount } = require('../../renderer/knob-wheel');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createMockUtility(options = {}) {
  const state = {
    status: createStatus({ deviceType: options.deviceType || 'Full', serial: options.serial }),
    micLevel: options.micLevel == null ? -18.5 : options.micLevel,
    commands: [],
    previousVolumes: {},
    sockets: new Set(),
  };

  function reportedVolume(requested) {
    const value = Math.max(0, Math.min(255, Math.round(Number(requested) || 0)));
    if (!options.quantize) return value;
    // Observed full-size read-back: 126 settles at 128, and 121 settles at 118.
    if (value === 126) return 128;
    if (value === 121) return 118;
    return value;
  }

  function mixerFor(serial) {
    return state.status.mixers[serial];
  }

  function firstSerial() {
    return Object.keys(state.status.mixers)[0];
  }

  if (options.genderStyle) {
    const mixer = mixerFor(firstSerial());
    if (mixer && mixer.effects) mixer.effects.current.gender.style = options.genderStyle;
  }

  if (options.emptySampler) {
    const mixer = mixerFor(firstSerial());
    if (mixer && mixer.sampler) {
      for (const bank of Object.values(mixer.sampler.banks)) {
        for (const button of Object.values(bank)) button.samples = [];
      }
    }
  }

  function applyDeviceCommand(serial, command) {
    const mixer = mixerFor(serial);
    if (!mixer) return { Error: `Device ${serial} is not connected` };
    const name = typeof command === 'string' ? command : Object.keys(command)[0];
    const args = typeof command === 'string' ? undefined : command[name];

    switch (name) {
      case 'SetVolume':
        mixer.levels.volumes[args[0]] = reportedVolume(args[1]);
        break;
      case 'SetFaderMuteState': {
        const fader = mixer.fader_status[args[0]];
        const channel = fader.channel;
        const next = args[1];
        const full = mixer.hardware.device_type !== 'Mini';
        if (full && next !== 'Unmuted' && fader.mute_state === 'Unmuted') {
          state.previousVolumes[channel] = mixer.levels.volumes[channel];
          mixer.levels.volumes[channel] = 0;
        }
        if (full && next === 'Unmuted' && fader.mute_state !== 'Unmuted') {
          const restored = state.previousVolumes[channel];
          if (restored != null) mixer.levels.volumes[channel] = reportedVolume(restored);
        }
        fader.mute_state = next;
        break;
      }
      case 'SetCoughMuteState':
        mixer.cough_button.state = args;
        break;
      case 'SetRouter':
        mixer.router[args[0]][args[1]] = Boolean(args[2]);
        break;
      case 'SetGateActive':
        mixer.mic_status.noise_gate.enabled = Boolean(args);
        break;
      case 'SetGateThreshold':
        mixer.mic_status.noise_gate.threshold = args;
        break;
      case 'SetCompressorThreshold':
        mixer.mic_status.compressor.threshold = args;
        break;
      case 'SetCompressorRatio':
        mixer.mic_status.compressor.ratio = args;
        break;
      case 'SetCompressorMakeupGain':
        mixer.mic_status.compressor.makeup_gain = args;
        break;
      case 'SetDeeser':
        mixer.levels.deess = args;
        break;
      case 'SetEqGain':
        mixer.mic_status.equaliser.gain[args[0]] = args[1];
        break;
      case 'SetEqMiniGain':
        mixer.mic_status.equaliser_mini.gain[args[0]] = args[1];
        break;
      case 'SetMicrophoneGain':
        mixer.mic_status.mic_gains[args[0]] = args[1];
        break;
      case 'SetActiveEffectPreset':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.active_preset = args;
        break;
      case 'LoadEffectPreset':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.preset_names[mixer.effects.active_preset] = args;
        break;
      case 'SetReverbAmount':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.current.reverb.amount = options.quantizeEffects ? utilityEffectPercent(args) : args;
        break;
      case 'SetPitchAmount':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.current.pitch.amount = args;
        break;
      case 'SetEchoAmount':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.current.echo.amount = options.quantizeEffects ? utilityEffectPercent(args) : args;
        break;
      case 'SetGenderAmount':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        if (options.quantizeGender) applyGenderAmount(mixer.effects.current.gender, args);
        else mixer.effects.current.gender.amount = args;
        break;
      case 'SetMegaphoneEnabled':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.current.megaphone.is_enabled = Boolean(args);
        break;
      case 'SetRobotEnabled':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.current.robot.is_enabled = Boolean(args);
        break;
      case 'SetHardTuneEnabled':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.current.hard_tune.is_enabled = Boolean(args);
        break;
      case 'SetFXEnabled':
        if (!mixer.effects) return { Error: 'Effects are not available on this device' };
        mixer.effects.is_enabled = Boolean(args);
        break;
      case 'SetActiveSamplerBank':
        if (!mixer.sampler) return { Error: 'Sampler is not available on this device' };
        mixer.sampler.active_bank = args;
        break;
      case 'PlayNextSample': {
        if (!mixer.sampler) return { Error: 'Sampler is not available on this device' };
        const button = mixer.sampler.banks[args[0]] && mixer.sampler.banks[args[0]][args[1]];
        if (!button) return { Error: 'Sampler slot is not valid' };
        if (!Array.isArray(button.samples) || button.samples.length === 0) {
          return { Error: 'Sampler slot has no samples' };
        }
        button.is_playing = true;
        break;
      }
      case 'StopSamplePlayback': {
        if (!mixer.sampler) return { Error: 'Sampler is not available on this device' };
        mixer.sampler.banks[args[0]][args[1]].is_playing = false;
        break;
      }
      case 'RemoveSampleByIndex': {
        if (!mixer.sampler) return { Error: 'Sampler is not available on this device' };
        const button = mixer.sampler.banks[args[0]][args[1]];
        button.samples.splice(Number(args[2]) || 0, 1);
        break;
      }
      case 'SetFader': {
        mixer.fader_status[args[0]].channel = args[1];
        break;
      }
      case 'ClearSampleProcessError':
        break;
      case 'LoadProfile':
        mixer.profile_name = args[0];
        break;
      case 'LoadMicProfile':
        mixer.mic_profile_name = args[0];
        break;
      case 'SaveProfile':
        break;
      case 'SaveProfileAs':
        mixer.profile_name = args;
        if (!state.status.files.profiles.includes(args)) state.status.files.profiles.push(args);
        break;
      case 'NewProfile':
        if (!state.status.files.profiles.includes(args)) state.status.files.profiles.push(args);
        mixer.profile_name = args;
        break;
      case 'SetGlobalColour':
        mixer.lighting.simple.Global = { colour_one: args };
        break;
      case 'SetFaderColours':
        mixer.lighting.faders[args[0]].colours = { colour_one: args[1], colour_two: args[2] };
        break;
      case 'SetAnimationMode':
        mixer.lighting.animation.mode = args;
        break;
      case 'SetButtonColours':
        mixer.lighting.buttons[args[0]] = {
          off_style: 'Dimmed',
          colours: { colour_one: args[1], colour_two: args[2] || args[1] },
        };
        break;
      default:
        return { Error: `Mock does not implement ${name}` };
    }
    return 'Ok';
  }

  function handleRequest(request) {
    state.commands.push(clone(request));
    if (request === 'Ping') return 'Ok';
    if (request === 'GetStatus') return { Status: clone(state.status) };
    if (request && typeof request === 'object') {
      if (request.Daemon === 'StopDaemon') {
        state.stopped = true;
        setImmediate(() => {
          try { server.close(); } catch (err) { /* already closing */ }
        });
        return 'Ok';
      }
      if (request.GetMicLevel) {
        const serial = request.GetMicLevel;
        if (!mixerFor(serial)) return { Error: `Device ${serial} is not connected` };
        return { MicLevel: state.micLevel };
      }
      if (request.Command) {
        const [serial, command] = request.Command;
        return applyDeviceCommand(serial, command);
      }
      if (request.RunFirmwareUpdate || request.ContinueFirmwareUpdate) {
        return { Error: 'Firmware updates are disabled in this mock' };
      }
    }
    return { Error: 'Unknown request' };
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/api/get-devices') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(state.status));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/command') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        let parsed;
        try {
          parsed = JSON.parse(body);
        } catch (err) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ Error: 'Invalid JSON' }));
          return;
        }
        const before = JSON.stringify(state.status);
        const response = handleRequest(parsed);
        if (JSON.stringify(state.status) !== before) broadcastStatus();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(response));
      });
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname !== '/api/websocket') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      state.sockets.add(ws);
      ws.on('close', () => state.sockets.delete(ws));
      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(String(raw));
        } catch (err) {
          ws.close();
          return;
        }
        const before = JSON.stringify(state.status);
        const response = handleRequest(msg.data);
        ws.send(JSON.stringify({ id: msg.id, data: response }));
        if (JSON.stringify(state.status) !== before) broadcastStatus();
      });
    });
  });

  function broadcastStatus() {
    const payload = JSON.stringify({
      data: {
        Patch: [{ op: 'replace', path: '', value: clone(state.status) }],
      },
    });
    // A root replace is valid JSON Patch. The client applies path "" by replacing the document.
    for (const ws of state.sockets) {
      if (ws.readyState === 1) ws.send(payload);
    }
  }

  function hardwareVolume(channel, value) {
    const mixer = mixerFor(firstSerial());
    mixer.levels.volumes[channel] = value;
    broadcastStatus();
  }

  function hardwareMute(fader, muteState) {
    const mixer = mixerFor(firstSerial());
    mixer.fader_status[fader].mute_state = muteState;
    broadcastStatus();
  }

  return {
    state,
    server,
    handleRequest,
    firstSerial,
    hardwareVolume,
    hardwareMute,
    broadcastStatus,
    listen(port = 0) {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
          const address = server.address();
          resolve({ host: '127.0.0.1', port: address.port });
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        for (const ws of state.sockets) {
          try { ws.close(); } catch (err) { /* socket already closed */ }
        }
        wss.close();
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
      });
    },
  };
}

module.exports = { createMockUtility };
