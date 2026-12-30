# GoXLR Pro X 1.0.2

Hardening release after the independent review of 1.0.1.

This build is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

## Downloads

| File | Use |
| --- | --- |
| `GoXLR-ProX-Setup-1.0.2.exe` | Per-user installer with a Start Menu shortcut. A desktop shortcut that already points at this app is reused. A shortcut that points elsewhere is left unchanged. |
| `GoXLR-ProX-1.0.2-win-x64.zip` | Portable folder. Keep the restore helpers beside the app |
| `GoXLR-ProX-Portable-1.0.2.exe` | Single portable executable. Unpacks to a temporary folder |

SHA-256 values are published with the release. This build is unsigned. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**, only after the file name and SHA-256 match this release.

## Fixes

- Electron is updated to the current supported stable release, 45.8.3.
- New windows are denied. http and https links open in the browser. The window does not navigate away from the app. Stream Deck Open accepts only http and https links.
- The WASAPI helper ignores a broken stdin pipe instead of crashing the app.
- A pad still plays when HTML audio does not start. Pro X falls back to Web Audio.
- Uninstall stops `goxlr-daemon.exe` only when Pro X started that daemon. A Utility the user started is left running.
- An upgrade reuses a desktop shortcut that already points at this app. A shortcut that points elsewhere is left unchanged.
- Old helper executables are no longer packed into the app.
- The portable zip includes `resources/elevate.exe`, matching the installed layout.

## Docs

The illustrated guide is in [docs/README.md](docs/README.md). The short install guide is [docs/INSTALL.md](docs/INSTALL.md). The control list is [CLICK-MAP.md](CLICK-MAP.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)
