# GoXLR Utility command mapping

GoXLR Pro X talks to GoXLR Utility on the local machine. Default address: `http://127.0.0.1:14564`.

v12 force-closes `GoXLR App.exe`, waits for that process to exit, then starts `goxlr-daemon.exe`. If the daemon stays running, Pro X keeps polling port 14564 every 50 ms for about 3 s and starts the daemon again only if the process exits, up to 3 starts. Utility 1.2.4 exposes `GetMicLevel` and does not stream per-channel meters. Live Levels use that mic reading plus WASAPI endpoint and audio-session peaks, including while Utility is in control. Stopping control sends `{"Daemon":"StopDaemon"}`. Volumes are bytes 0-255, written only after the user moves a fader. A nearby motorized settle is not copied back onto the fader the user just set. Sampler play commands are sent only when Utility reports samples on that bank and button.

| App action | Utility request |
| --- | --- |
| Read mixer state | `GET /api/get-devices` or `POST /api/command` with `"GetStatus"` |
| Live updates | `ws://127.0.0.1:14564/api/websocket` |
| Mic meter | `{"GetMicLevel":"<serial>"}` |
| Channel volume | `{"Command":["<serial>",{"SetVolume":["Mic",200]}]}` |
| Fader mute | `{"Command":["<serial>",{"SetFaderMuteState":["A","MutedToAll"]}]}` |
| Cough | `{"Command":["<serial>",{"SetCoughMuteState":"MutedToAll"}]}` |
| Routing | `{"Command":["<serial>",{"SetRouter":["Microphone","Headphones",true]}]}` |
| Noise gate on/off | `{"Command":["<serial>",{"SetGateActive":true}]}` |
| Gate threshold | `{"Command":["<serial>",{"SetGateThreshold":-40}]}` |
| Compressor threshold | `{"Command":["<serial>",{"SetCompressorThreshold":-18}]}` |
| Compressor ratio | `{"Command":["<serial>",{"SetCompressorRatio":6}]}` (numeric enum) |
| De-esser | `{"Command":["<serial>",{"SetDeeser":35}]}` |
| EQ gain, full GoXLR | `{"Command":["<serial>",{"SetEqGain":["Equalizer1KHz",2]}]}` |
| EQ gain, Mini | `{"Command":["<serial>",{"SetEqMiniGain":["Equalizer1KHz",2]}]}` |
| Mic gain | `{"Command":["<serial>",{"SetMicrophoneGain":["Dynamic",40]}]}` |
| Effect preset button | `{"Command":["<serial>",{"SetActiveEffectPreset":"Preset1"}]}` |
| Reverb / Echo knobs | `SetReverbAmount`, `SetEchoAmount` |
| Pitch / Morph knobs | `SetPitchAmount`, `SetGenderAmount` |
| Megaphone / Robot / Hardtune / FX | `SetMegaphoneEnabled`, `SetRobotEnabled`, `SetHardTuneEnabled`, `SetFXEnabled` |
| Sampler bank | `{"Command":["<serial>",{"SetActiveSamplerBank":"A"}]}` |
| Sampler pad | Local playback on the Sample endpoint. `PlayNextSample` is not sent from a pad click. `StopSamplePlayback` is sent only for a slot Utility reports as playing. |
| Load profile | `{"Command":["<serial>",{"LoadProfile":["Default",false]}]}` |
| Save profile | `{"Command":["<serial>","SaveProfile"]}` |
| Load mic profile | `{"Command":["<serial>",{"LoadMicProfile":["Default",false]}]}` |
| Stop Utility daemon | `{"Daemon":"StopDaemon"}` |
| Lighting | `SetGlobalColour`, `SetFaderColours`, `SetAnimationMode` |

Firmware commands (`RunFirmwareUpdate`, `ContinueFirmwareUpdate`) are not implemented in this app.

Compressor, EQ, and de-esser toggles are app-side because the Utility API exposes levels rather than a single on/off switch for each of those processors. Turning one off stores the current value in this app's settings and sends a neutral value. Turning it back on restores the stored value. Auto Gain is also stored by this app; the Utility API has no Auto Gain command.

Utility mode uses the websocket patch stream for fader and mute updates. `GetMicLevel` is the microphone meter when Utility is connected.

## Official GoXLR app

The official app connects to `ws://127.0.0.1:6805/?GOXLRApp`. Pro X listens on that port, the same role as the official Stream Deck plugin.

| App action | Official message |
| --- | --- |
| Read profiles | `propertyInspectorDidAppear` on `com.tchelicon.goxlr.profilechange` |
| Load profile | `keyUp` with `SelectedProfile` |
| Routing | `keyUp` on `com.tchelicon.goxlr.routingtable` with `RoutingAction`, `RoutingInput`, and `RoutingOutput` |

The official link cannot read fader volumes, mutes, effects, knobs, sampler state, or mic level. Those gaps are filled from Windows WASAPI endpoint meters and volumes. See the README for the full limit list.

Live Levels for System, Game, Chat, Music, Sample, Broadcast Stream Mix, and the mic use `IAudioMeterInformation` endpoint peaks and the active session peaks on those same devices.
