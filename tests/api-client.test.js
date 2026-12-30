'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { GoXLRClient, GoXLRClientError } = require('../src/goxlr/client');
const { createMockUtility } = require('../src/goxlr/mock-server');
const { deviceCommand, tupleCommand } = require('../src/goxlr/protocol');

describe('GoXLR Utility API client', () => {
  let mock;
  let client;
  let serial;

  before(async () => {
    mock = createMockUtility({ deviceType: 'Full' });
    const addr = await mock.listen(0);
    client = new GoXLRClient({ host: addr.host, port: addr.port, timeoutMs: 2000 });
    serial = mock.firstSerial();
  });

  after(async () => {
    await mock.close();
  });

  it('reads daemon status and the device list', async () => {
    const status = await client.getStatus();
    assert.equal(status.mixers[serial].hardware.device_type, 'Full');
    assert.equal(status.files.profiles.includes('Default'), true);

    const devices = await client.getDevices();
    assert.equal(devices.mixers[serial].profile_name, 'Default');
    assert.equal(devices.config.http_settings.port, 14564);
  });

  it('sets fader channel volume with SetVolume', async () => {
    await client.setVolume(serial, 'Mic', 201);
    const status = await client.getStatus();
    assert.equal(status.mixers[serial].levels.volumes.Mic, 201);
    const sent = mock.state.commands.find((cmd) => cmd && cmd.Command && cmd.Command[1].SetVolume);
    assert.deepEqual(sent, deviceCommand(serial, tupleCommand('SetVolume', ['Mic', 201])));
  });

  it('reads back a quantized volume and still accepts the same set again', async () => {
    const quant = createMockUtility({ deviceType: 'Full', serial: 'QUANT-001', quantize: true });
    const addr = await quant.listen(0);
    const quantClient = new GoXLRClient({ host: addr.host, port: addr.port, timeoutMs: 2000 });
    try {
      await quantClient.setVolume('QUANT-001', 'System', 126);
      let devices = await quantClient.getDevices();
      assert.equal(devices.mixers['QUANT-001'].levels.volumes.System, 128);
      await quantClient.setVolume('QUANT-001', 'System', 126);
      devices = await quantClient.getDevices();
      assert.equal(devices.mixers['QUANT-001'].levels.volumes.System, 128);
      const sets = quant.state.commands.filter((cmd) => cmd && cmd.Command && cmd.Command[1] && cmd.Command[1].SetVolume);
      assert.equal(sets.length, 2);
      assert.deepEqual(sets[1].Command[1].SetVolume, ['System', 126]);
      await quantClient.setVolume('QUANT-001', 'System', 121);
      devices = await quantClient.getDevices();
      assert.equal(devices.mixers['QUANT-001'].levels.volumes.System, 118);
    } finally {
      await quant.close();
    }
  });

  it('reads back the restored volume after unmute', async () => {
    const quant = createMockUtility({ deviceType: 'Full', serial: 'QUANT-002', quantize: true });
    const addr = await quant.listen(0);
    const quantClient = new GoXLRClient({ host: addr.host, port: addr.port, timeoutMs: 2000 });
    try {
      await quantClient.setVolume('QUANT-002', 'Mic', 126);
      await quantClient.setFaderMute('QUANT-002', 'A', 'MutedToAll');
      let devices = await quantClient.getDevices();
      assert.equal(devices.mixers['QUANT-002'].levels.volumes.Mic, 0);
      await quantClient.setFaderMute('QUANT-002', 'A', 'Unmuted');
      devices = await quantClient.getDevices();
      assert.equal(devices.mixers['QUANT-002'].fader_status.A.mute_state, 'Unmuted');
      assert.equal(devices.mixers['QUANT-002'].levels.volumes.Mic, 128);
    } finally {
      await quant.close();
    }
  });

  it('mutes and unmutes a fader', async () => {
    await client.setFaderMute(serial, 'A', 'MutedToAll');
    let status = await client.getStatus();
    assert.equal(status.mixers[serial].fader_status.A.mute_state, 'MutedToAll');
    await client.setFaderMute(serial, 'A', 'Unmuted');
    status = await client.getStatus();
    assert.equal(status.mixers[serial].fader_status.A.mute_state, 'Unmuted');
  });

  it('toggles the cough mute', async () => {
    await client.setCoughMute(serial, 'MutedToAll');
    const status = await client.getStatus();
    assert.equal(status.mixers[serial].cough_button.state, 'MutedToAll');
    const sent = mock.state.commands.at(-2);
    assert.deepEqual(sent, { Command: [serial, { SetCoughMuteState: 'MutedToAll' }] });
  });

  it('updates the routing matrix', async () => {
    await client.setRouter(serial, 'Music', 'ChatMic', true);
    const status = await client.getStatus();
    assert.equal(status.mixers[serial].router.Music.ChatMic, true);
    assert.deepEqual(
      mock.state.commands.find((cmd) => cmd && cmd.Command && cmd.Command[1].SetRouter && cmd.Command[1].SetRouter[0] === 'Music'),
      { Command: [serial, { SetRouter: ['Music', 'ChatMic', true] }] },
    );
  });

  it('controls gate, compressor, de-esser, and EQ', async () => {
    await client.setGateActive(serial, false);
    await client.setGateThreshold(serial, -32);
    await client.setCompressorThreshold(serial, -12);
    await client.setCompressorRatio(serial, 9);
    await client.setDeesser(serial, 0);
    await client.setEqGain(serial, 'Equalizer1KHz', 3, false);

    const mixer = (await client.getStatus()).mixers[serial];
    assert.equal(mixer.mic_status.noise_gate.enabled, false);
    assert.equal(mixer.mic_status.noise_gate.threshold, -32);
    assert.equal(mixer.mic_status.compressor.threshold, -12);
    assert.equal(mixer.mic_status.compressor.ratio, 9);
    assert.equal(mixer.levels.deess, 0);
    assert.equal(mixer.mic_status.equaliser.gain.Equalizer1KHz, 3);
  });

  it('controls effect presets, knobs, and voice buttons', async () => {
    await client.setActiveEffectPreset(serial, 'Preset2');
    await client.setReverbAmount(serial, 64);
    await client.setPitchAmount(serial, -6);
    await client.setEchoAmount(serial, 40);
    await client.setGenderAmount(serial, 8);
    await client.setMegaphoneEnabled(serial, true);
    await client.setRobotEnabled(serial, true);
    await client.setHardTuneEnabled(serial, true);
    await client.setFxEnabled(serial, false);

    const effects = (await client.getStatus()).mixers[serial].effects;
    assert.equal(effects.active_preset, 'Preset2');
    assert.equal(effects.current.reverb.amount, 64);
    assert.equal(effects.current.pitch.amount, -6);
    assert.equal(effects.current.echo.amount, 40);
    assert.equal(effects.current.gender.amount, 8);
    assert.equal(effects.current.megaphone.is_enabled, true);
    assert.equal(effects.current.robot.is_enabled, true);
    assert.equal(effects.current.hard_tune.is_enabled, true);
    assert.equal(effects.is_enabled, false);
  });

  it('switches sampler banks and plays a pad', async () => {
    await client.setActiveSamplerBank(serial, 'B');
    await client.playNextSample(serial, 'B', 'TopLeft');
    const sampler = (await client.getStatus()).mixers[serial].sampler;
    assert.equal(sampler.active_bank, 'B');
    assert.equal(sampler.banks.B.TopLeft.is_playing, true);
    await client.stopSamplePlayback(serial, 'B', 'TopLeft');
  });

  it('loads and saves profiles', async () => {
    await client.loadProfile(serial, 'Gaming', false);
    let status = await client.getStatus();
    assert.equal(status.mixers[serial].profile_name, 'Gaming');
    await client.saveProfileAs(serial, 'Night Stream');
    status = await client.getStatus();
    assert.equal(status.mixers[serial].profile_name, 'Night Stream');
    assert.equal(status.files.profiles.includes('Night Stream'), true);
  });

  it('sets lighting colours', async () => {
    await client.setGlobalColour(serial, '#22d3ee');
    await client.setFaderColours(serial, 'A', '00E5FF', 'C026FF');
    await client.setAnimationMode(serial, 'Ripple');
    const lighting = (await client.getStatus()).mixers[serial].lighting;
    assert.equal(lighting.simple.Global.colour_one, '22D3EE');
    assert.equal(lighting.faders.A.colours.colour_one, '00E5FF');
    assert.equal(lighting.animation.mode, 'Ripple');
  });

  it('reads the microphone level', async () => {
    const level = await client.getMicLevel(serial);
    assert.equal(level, -18.5);
    const sent = mock.state.commands.find((cmd) => cmd && cmd.GetMicLevel);
    assert.deepEqual(sent, { GetMicLevel: serial });
  });

  it('surfaces Utility errors', async () => {
    await assert.rejects(
      () => client.setVolume('missing-serial', 'Mic', 10),
      (err) => err instanceof GoXLRClientError && /not connected/.test(err.message),
    );
  });

  it('talks over the websocket with request ids', async () => {
    const ws = new WebSocket(client.websocketUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve);
      ws.addEventListener('error', reject);
    });
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('websocket timeout')), 2000);
      ws.addEventListener('message', (event) => {
        clearTimeout(timer);
        resolve(JSON.parse(event.data));
      });
      ws.send(JSON.stringify({ id: 72, data: 'GetStatus' }));
    });
    ws.close();
    assert.equal(reply.id, 72);
    assert.equal(reply.data.Status.mixers[serial].hardware.serial_number, serial);
  });
});

describe('GoXLR Mini mock', () => {
  it('reports Mini hardware and rejects full-size effect commands', async () => {
    const mock = createMockUtility({ deviceType: 'Mini' });
    const addr = await mock.listen(0);
    const client = new GoXLRClient({ host: addr.host, port: addr.port });
    const serial = mock.firstSerial();
    try {
      const status = await client.getStatus();
      assert.equal(status.mixers[serial].hardware.device_type, 'Mini');
      assert.equal(status.mixers[serial].effects, null);
      assert.equal(status.mixers[serial].sampler, null);
      await assert.rejects(() => client.setReverbAmount(serial, 10), /not available/);
      await client.setEqGain(serial, 'Equalizer1KHz', 2, true);
      const next = await client.getStatus();
      assert.equal(next.mixers[serial].mic_status.equaliser_mini.gain.Equalizer1KHz, 2);
    } finally {
      await mock.close();
    }
  });
});

describe('unreachable Utility', () => {
  it('fails clearly when nothing is listening', async () => {
    const client = new GoXLRClient({ host: '127.0.0.1', port: 1, timeoutMs: 400 });
    await assert.rejects(() => client.getStatus(), /Could not reach GoXLR Utility/);
  });
});
