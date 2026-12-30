# GoXLR Pro X 1.0.1

Bug-fix release after the 1.0.0 Windows install test on a real GoXLR.

This build is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

## Downloads

| File | Use |
| --- | --- |
| `GoXLR-ProX-Setup-1.0.1.exe` | Per-user installer with a Start Menu shortcut and a desktop shortcut that does not replace an existing one |
| `GoXLR-ProX-1.0.1-win-x64.zip` | Portable folder. Keep the restore helpers beside the app |
| `GoXLR-ProX-Portable-1.0.1.exe` | Single portable executable. Unpacks to a temporary folder |

SHA-256 values are published with the release. This build is unsigned. If Windows SmartScreen warns you, choose **More info**, then **Run anyway**, only after the file name and SHA-256 match this release.

## Fixes

- The first takeover waits up to about 10 seconds for a cold Utility daemon and shows **Taking over…**. A daemon that is already serving the mixer stays on the fast path.
- If takeover fails, Pro X stops the daemon it started, opens the official GoXLR App again, and checks that the official app is running.
- Restore from the hotkey, title bar, tray, watchdog, Panic, or quit stops the Utility daemon Pro X started.
- Takeover reuses a healthy daemon that is already running. If the daemon is running but not answering, Pro X restarts it instead of failing with “already running”.
- The installer does not replace an existing desktop shortcut named GoXLR Pro X. The uninstaller removes only the shortcut it created, and only when that shortcut still points at the installed app.
- The uninstaller closes Pro X and its helpers, then removes the install folder. If a file is still locked, it retries and schedules the leftover for deletion on reboot.

## Click check

Every tab, button, toggle, knob, slider, pad, profile row, routing checkbox, dropdown, title-bar button, and tray item is listed in [CLICK-MAP.md](CLICK-MAP.md). The automated click-everything test activates each control in demo mode. A real GoXLR check of the same list is separate.

Auto Gain stays disabled with the tooltip **Requires the official GoXLR App**, because Utility has no Auto Gain command. An unassigned Stream Deck key stays disabled with **No action assigned**.

## Docs

The illustrated guide is in [docs/README.md](docs/README.md). The short install guide is [docs/INSTALL.md](docs/INSTALL.md). The control list is [CLICK-MAP.md](CLICK-MAP.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)
