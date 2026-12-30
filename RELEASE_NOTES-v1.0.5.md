# GoXLR Pro X 1.0.5

Fix release after the real-hardware check of 1.0.4.

This build is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

## Downloads

| File | Use |
| --- | --- |
| `GoXLR-ProX-Setup-1.0.5.exe` | Per-user installer with a Start Menu shortcut. A desktop shortcut that already points at this app is reused. A shortcut that points elsewhere is left unchanged. |
| `GoXLR-ProX-1.0.5-win-x64.zip` | Portable folder. Keep the restore helpers beside the app |
| `GoXLR-ProX-Portable-1.0.5.exe` | Single portable executable. Unpacks to a temporary folder |

SHA-256 values are published with the release. This build is unsigned. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**, only after the file name and SHA-256 match this release.

## Fixes

- Closing the window while Pro X holds control restores the official GoXLR App before exit. The window stays open until that restore finishes: the Utility daemon stops, the official app starts, and Pro X waits for it. Tray Quit already did this. The window close button and a normal app quit now do the same.
- Tray updates are ignored after the tray is destroyed, and a tray refresh cannot abort the restore. If the restore path hits an error, Pro X still stops the daemon and launches the official app.
- Windows shutdown, logoff, and process exit signals run the same restore on a best-effort basis.

## Docs

The illustrated guide is in [docs/README.md](docs/README.md). The short install guide is [docs/INSTALL.md](docs/INSTALL.md). The control list is [CLICK-MAP.md](CLICK-MAP.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)
