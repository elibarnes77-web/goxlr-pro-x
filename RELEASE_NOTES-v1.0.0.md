# GoXLR Pro X 1.0.0

First public release of GoXLR Pro X, a Windows control window for a TC-Helicon GoXLR or GoXLR Mini.

![GoXLR Pro X home screen in demo mode](docs/images/hero.png)

This build is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

## Downloads

| File | Use |
| --- | --- |
| `GoXLR-ProX-Setup-1.0.0.exe` | Per-user installer with Start Menu shortcut and optional desktop shortcut |
| `GoXLR-ProX-1.0.0-win-x64.zip` | Portable folder. Keep the restore helpers beside the app |
| `GoXLR-ProX-Portable-1.0.0.exe` | Single portable executable. Unpacks to a temporary folder |

SHA-256 values are published with the release. This build is unsigned. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**, only after the file name and SHA-256 match this release.

## What is in 1.0.0

- Neon vector Home screen with mixer faders, routing, sampler, lighting, profiles, and an on-screen Stream Deck.
- Empty sampler pads. Load your own WAV, MP3, OGG, M4A, or FLAC files.
- New installs start in official-app mode. Pro X does not take over the mixer by itself.
- The first switch to Pro X control asks once. That switch closes only `GoXLR App.exe`.
- `Ctrl+Alt+Shift+G` or the title-bar button returns control to the official app.
- System check lists the official GoXLR app, GoXLR Utility, the Elgato Stream Deck app, and OBS Studio. **Get it** opens the official download page. Features unlock after install without a restart.
- Every default Stream Deck key does a real action. **Auto Detect** and **Edit Layout** are included. The on-screen deck works with no Stream Deck hardware.
- Optional actions that need OBS or the Stream Deck app stay disabled until that app is found.
- Panic restore finds the official app on the PC and does not touch the audio driver.
- Settings stay in `%APPDATA%\GoXLR-ProX`. No telemetry.

## Requirements

Windows 10 or Windows 11, 64-bit.

- Official TC-Helicon GoXLR app and drivers, for official-app mode and restore
- GoXLR Utility, for Pro X takeover
- Elgato Stream Deck app, optional
- OBS Studio, optional

## Docs

The illustrated guide, Stream Deck button table, and troubleshooting notes are in [docs/README.md](docs/README.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)
