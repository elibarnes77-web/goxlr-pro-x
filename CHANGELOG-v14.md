# GoXLR Pro X v14

Eli said the v13 UI looked dull. v14 keeps the v13 sharpness, edge-to-edge layout, slim 30 px title bar, and takeover timing, and brings back the neon look from the Unified Control Suite v4.0 mockup. Everything is vector and CSS, so it stays crisp at 4K and 8K.

## Look

- Panel borders use layered cyan and purple outer glows, with a light inner glow.
- The backdrop is a deep blue-violet gradient with a soft bloom behind the mixer.
- The Home tab is a bright purple gradient. Channel tiles glow cyan. Active mute buttons glow magenta. Knobs have neon arc rings. Sampler pads have glowing outlines. The mic/FX button glows cyan.
- Fader LED columns run from purple at the bottom to cyan at the top, and lit segments glow.
- The GOXLR PRO X logo uses a magenta-purple glowing X.
- Stream Deck keys show SVG icons with neon outlines: mic mute, cough, chat, music, game, bank, intro, stop, record, profile, system, lights, FX, folder, and multi.
- Routing checkmarks are centered on the same column boxes as Mic, Music, Chat, Game, System, and Samples.
- Live Levels stay dark at rest and fill from the bottom, green then yellow then red. Lit segments glow. The glow is a box-shadow on the lit segment, not a filter on the moving meter fill.

## Unchanged

- Takeover still force-closes only `GoXLR App.exe`, starts the Utility daemon when that process exits, and waits until `/api/get-devices` shows a mixer.
- Pro X still never writes official GoXLR files or the official GoXLR documents folder, and it never touches `GoXLRAudioCplApp` or the driver.

## Build

- Portable: `GoXLR-ProX-Portable-v14.exe`
  - sha256 `c19cf9debd5a16cb4fe7cb1beab70639cf4b09efeaad384f89f1015edeac75d0`
- Panic restore: `GoXLR-Panic-Restore.exe`
  - sha256 `2338938b20555feba2fd8a9af39f096e1747a7ae1d650bfd051e492f1cad2eb2`
  - closes `GoXLR-ProX-Portable-v14.exe`
- Tests: 83/83 passed.
