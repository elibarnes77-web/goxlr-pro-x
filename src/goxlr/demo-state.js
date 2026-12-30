'use strict';

const CHANNELS = ['Mic', 'Music', 'Chat', 'Game', 'System', 'Sample', 'LineIn', 'Console'];
const FADERS = ['A', 'B', 'C', 'D'];
const INPUTS = ['Microphone', 'Chat', 'Music', 'Game', 'Console', 'LineIn', 'System', 'Samples'];
const OUTPUTS = ['Headphones', 'BroadcastMix', 'ChatMic', 'Sampler', 'LineOut', 'StreamMix2'];

function routerMap(enabledPairs) {
  const router = {};
  for (const input of INPUTS) {
    router[input] = {};
    for (const output of OUTPUTS) router[input][output] = false;
  }
  for (const [input, output] of enabledPairs) {
    if (router[input]) router[input][output] = true;
  }
  return router;
}

function volumes(values) {
  const out = {
    Mic: 210, LineIn: 120, Console: 140, System: 150, Game: 170,
    Chat: 160, Sample: 180, Music: 190, Headphones: 200, MicMonitor: 180, LineOut: 180,
  };
  return Object.assign(out, values || {});
}

function createMixer(options = {}) {
  const mini = options.deviceType === 'Mini';
  const serial = options.serial || (mini ? 'MINI-DEMO-001' : 'FULL-DEMO-001');
  const mixer = {
    hardware: {
      versions: { firmware: [1, 3, 40, 0], fpga_count: 1, dice: [0, 0, 0, 0] },
      serial_number: serial,
      manufactured_date: 'demo',
      device_type: mini ? 'Mini' : 'Full',
      colour_way: 'Black',
      usb_device: {
        manufacturer_name: 'TC-Helicon',
        product_name: mini ? 'GoXLR Mini' : 'GoXLR',
        version: [1, 0, 0],
        bus_number: 1,
        address: 2,
        identifier: null,
      },
    },
    shutdown_commands: [],
    sleep_commands: [],
    wake_commands: [],
    fader_status: {
      A: { channel: 'Mic', mute_type: 'All', scribble: null, mute_state: 'Unmuted' },
      B: { channel: 'Chat', mute_type: 'All', scribble: null, mute_state: 'Unmuted' },
      C: { channel: 'Music', mute_type: 'All', scribble: null, mute_state: 'Unmuted' },
      D: { channel: 'Game', mute_type: 'All', scribble: null, mute_state: 'Unmuted' },
    },
    mic_status: {
      mic_type: 'Dynamic',
      mic_gains: { Dynamic: 40, Condenser: 30, Jack: 20 },
      equaliser: {
        gain: {
          Equalizer31Hz: 0, Equalizer63Hz: 1, Equalizer125Hz: 2, Equalizer250Hz: 0,
          Equalizer500Hz: -1, Equalizer1KHz: 1, Equalizer2KHz: 2, Equalizer4KHz: 1,
          Equalizer8KHz: 0, Equalizer16KHz: -1,
        },
        frequency: {
          Equalizer31Hz: 31, Equalizer63Hz: 63, Equalizer125Hz: 125, Equalizer250Hz: 250,
          Equalizer500Hz: 500, Equalizer1KHz: 1000, Equalizer2KHz: 2000, Equalizer4KHz: 4000,
          Equalizer8KHz: 8000, Equalizer16KHz: 16000,
        },
      },
      equaliser_mini: {
        gain: {
          Equalizer90Hz: 0, Equalizer250Hz: 1, Equalizer500Hz: 0,
          Equalizer1KHz: 1, Equalizer3KHz: 0, Equalizer8KHz: -1,
        },
        frequency: {
          Equalizer90Hz: 90, Equalizer250Hz: 250, Equalizer500Hz: 500,
          Equalizer1KHz: 1000, Equalizer3KHz: 3000, Equalizer8KHz: 8000,
        },
      },
      noise_gate: {
        threshold: -40,
        attack: 10,
        release: 20,
        enabled: true,
        attenuation: 20,
      },
      compressor: {
        threshold: -18,
        ratio: 6,
        attack: 4,
        release: 8,
        makeup_gain: 4,
      },
    },
    levels: {
      submix_supported: !mini,
      output_monitor: 'Headphones',
      volumes: volumes(),
      submix: null,
      bleep: -20,
      deess: 35,
    },
    router: routerMap([
      ['Microphone', 'Headphones'],
      ['Microphone', 'ChatMic'],
      ['Microphone', 'StreamMix2'],
      ['Music', 'BroadcastMix'],
      ['Music', 'StreamMix2'],
      ['Chat', 'BroadcastMix'],
      ['Chat', 'StreamMix2'],
      ['Game', 'BroadcastMix'],
      ['Game', 'StreamMix2'],
      ['System', 'BroadcastMix'],
      ['System', 'StreamMix2'],
      ['Samples', 'BroadcastMix'],
      ['Samples', 'StreamMix2'],
    ]),
    cough_button: { is_toggle: false, mute_type: 'All', state: 'Unmuted' },
    lighting: {
      animation: { supported: !mini, mode: 'None', mod1: 0, mod2: 0, waterfall_direction: 'Off' },
      faders: {
        A: { style: 'GradientMeter', colours: { colour_one: '00E5FF', colour_two: 'C026FF' } },
        B: { style: 'GradientMeter', colours: { colour_one: '00E5FF', colour_two: 'C026FF' } },
        C: { style: 'GradientMeter', colours: { colour_one: '00E5FF', colour_two: 'C026FF' } },
        D: { style: 'GradientMeter', colours: { colour_one: '00E5FF', colour_two: 'C026FF' } },
      },
      buttons: {},
      simple: { Global: { colour_one: '7C3AED' }, Accent: { colour_one: '22D3EE' } },
      sampler: {},
      encoders: {},
    },
    effects: mini ? null : {
      is_enabled: true,
      active_preset: 'Preset2',
      preset_names: {
        Preset1: 'Studio', Preset2: 'Radio', Preset3: 'Arena',
        Preset4: 'Soft', Preset5: 'Bright', Preset6: 'Custom',
      },
      current: {
        reverb: {
          style: 'Library', amount: 42, decay: 1200, early_level: 0, tail_level: 0,
          pre_delay: 10, lo_colour: 0, hi_colour: 0, hi_factor: 0, diffuse: 0,
          mod_speed: 0, mod_depth: 0, raw_encoder: 42,
        },
        echo: {
          style: 'Quarter', amount: 28, feedback: 20, tempo: 120, delay_left: 200,
          delay_right: 200, feedback_left: 20, feedback_right: 20,
          feedback_xfb_l_to_r: 0, feedback_xfb_r_to_l: 0, raw_encoder: 28,
        },
        pitch: { style: 'Narrow', amount: 0, character: 10, raw_encoder: 0 },
        gender: { style: 'Narrow', amount: 0, raw_encoder: 0 },
        megaphone: { is_enabled: false, style: 'Megaphone', amount: 40, post_gain: 0 },
        robot: {
          is_enabled: false, style: 'Robot1', low_gain: 0, low_freq: 10, low_width: 10,
          mid_gain: 0, mid_freq: 20, mid_width: 10, high_gain: 0, high_freq: 30, high_width: 10,
          waveform: 0, pulse_width: 10, threshold: 0, dry_mix: 0,
        },
        hard_tune: { is_enabled: false, style: 'Natural', amount: 40, rate: 20, window: 40, source: 'All' },
      },
    },
    sampler: mini ? null : {
      processing_state: { progress: null, last_error: null },
      active_bank: 'A',
      clear_active: false,
      record_buffer: 0,
      banks: {
        A: sampleBank('', '', '', ''),
        B: sampleBank('', '', '', ''),
        C: sampleBank('', '', '', ''),
      },
    },
    settings: {
      display: { gate: 'Simple', compressor: 'Simple', equaliser: 'Simple', equaliser_fine: 'Simple' },
      mute_hold_duration: 1000,
      vc_mute_also_mute_cm: false,
      enable_monitor_with_fx: true,
      reset_sampler_on_clear: false,
      lock_faders: false,
      fade_duration: 500,
      vod_mode: 'Routable',
    },
    button_down: {},
    profile_name: options.profile || 'Default',
    mic_profile_name: 'Default',
  };
  return mixer;
}

function sampleBank(a, b, c, d) {
  const button = (name) => ({
    function: 'PlayNext',
    order: 'Sequential',
    samples: [{ name, start_pct: 0, stop_pct: 100 }],
    is_playing: false,
    is_recording: false,
  });
  return { TopLeft: button(a), TopRight: button(b), BottomLeft: button(c), BottomRight: button(d) };
}

function createStatus(options = {}) {
  const mixer = createMixer(options);
  const serial = mixer.hardware.serial_number;
  return {
    config: {
      http_settings: { enabled: true, bind_address: '127.0.0.1', cors_enabled: true, port: 14564 },
      daemon_version: '1.2.4-mock',
      driver_interface: { interface: 'TUSB', version: null },
      latest_firmware: null,
      locale: { user_locale: null, system_locale: 'en' },
      activation: { active_path: null, app_path: null },
      autostart_enabled: true,
      show_tray_icon: true,
      tts_enabled: null,
      allow_network_access: false,
      log_level: 'Info',
      firmware_source: 'Live',
      open_ui_on_launch: false,
      platform: 'mock',
      handle_macos_aggregates: false,
    },
    firmware: {},
    mixers: { [serial]: mixer },
    paths: {
      profile_directory: 'mock/profiles',
      mic_profile_directory: 'mock/mic-profiles',
      samples_directory: 'mock/samples',
      presets_directory: 'mock/presets',
      icons_directory: 'mock/icons',
      logs_directory: 'mock/logs',
    },
    files: {
      profiles: ['Default', 'Streaming', 'Gaming', 'Recording', 'Podcast', 'Music', 'Custom'],
      mic_profiles: ['Default'],
      presets: ['Studio', 'Radio'],
      samples: {},
      icons: [],
    },
  };
}

module.exports = { createStatus, createMixer, CHANNELS, FADERS, INPUTS, OUTPUTS };
