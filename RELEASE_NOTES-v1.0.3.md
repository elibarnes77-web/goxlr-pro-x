# GoXLR Pro X 1.0.3

Polish release after the real-hardware check of 1.0.2.

This build is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

## Downloads

| File | Use |
| --- | --- |
| `GoXLR-ProX-Setup-1.0.3.exe` | Per-user installer with a Start Menu shortcut. A desktop shortcut that already points at this app is reused. A shortcut that points elsewhere is left unchanged. |
| `GoXLR-ProX-1.0.3-win-x64.zip` | Portable folder. Keep the restore helpers beside the app |
| `GoXLR-ProX-Portable-1.0.3.exe` | Single portable executable. Unpacks to a temporary folder |

SHA-256 values are published with the release. This build is unsigned. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**, only after the file name and SHA-256 match this release.

## Fixes

- Reverb and Echo knobs move when the wheel is scrolled up or down. Utility stores those amounts on a 0-24 knob, so a one-percent step used to stay on the same knob when scrolling up. Pitch, Gender, and the other knobs use the same wheel direction and stay inside their range.
- The uninstaller asks for a reboot only when a file is still locked and has been scheduled for removal on the next restart.
- The on-screen Stream Deck Bank key switches to the next bank, highlights that bank, and shows **Bank X selected.**

## Docs

The illustrated guide is in [docs/README.md](docs/README.md). The short install guide is [docs/INSTALL.md](docs/INSTALL.md). The control list is [CLICK-MAP.md](CLICK-MAP.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)
