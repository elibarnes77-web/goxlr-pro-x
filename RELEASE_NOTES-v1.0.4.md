# GoXLR Pro X 1.0.4

Fix release after the real-hardware check of 1.0.3.

This build is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

## Downloads

| File | Use |
| --- | --- |
| `GoXLR-ProX-Setup-1.0.4.exe` | Per-user installer with a Start Menu shortcut. A desktop shortcut that already points at this app is reused. A shortcut that points elsewhere is left unchanged. |
| `GoXLR-ProX-1.0.4-win-x64.zip` | Portable folder. Keep the restore helpers beside the app |
| `GoXLR-ProX-Portable-1.0.4.exe` | Single portable executable. Unpacks to a temporary folder |

SHA-256 values are published with the release. This build is unsigned. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**, only after the file name and SHA-256 match this release.

## Fixes

- Gender wheel up and drag follow the GoXLR Utility encoder. Utility stores Gender on a knob from -24 to 24, and the displayed amount depends on style: Narrow -12..12, Medium -25..25, Wide -50..50. A one-step write often stayed on the same encoder, so wheel up did not raise Gender and drag stopped short of the true maximum. Wheel up and wheel down now move to the next encoder step that changes the displayed amount, and drag can reach that style maximum.
- Closing Pro X while it holds control restores the official GoXLR App before exit. The window close button, tray Quit, and app exit use the same restore as the title-bar button: stop the Utility daemon if Pro X started it, relaunch the official app, and dismiss its update popup. Windows shutdown or logoff does the same restore on a best-effort basis.
- Pro X no longer takes control automatically because the last session was in control. Every launch starts in official-app mode unless **Take control when Pro X starts** is on. That setting is off by default. When it is on, a 3-second notice lets you cancel before Pro X takes control.

## Docs

The illustrated guide is in [docs/README.md](docs/README.md). The short install guide is [docs/INSTALL.md](docs/INSTALL.md). The control list is [CLICK-MAP.md](CLICK-MAP.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)
