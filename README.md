# GoXLR Pro X

<p>
  <img src="docs/images/badge-version.png" alt="Version 1.0.5" height="32">
  <img src="docs/images/badge-windows.png" alt="Windows 10 and Windows 11" height="32">
  <img src="docs/images/badge-license.png" alt="MIT license" height="32">
</p>

![GoXLR Pro X home screen in demo mode](docs/images/hero.png)

GoXLR Pro X is a Windows control window for a TC-Helicon GoXLR or GoXLR Mini. The Home screen keeps the mixer, routing, sampler, lighting, and an on-screen Stream Deck in one neon layout.

This is unofficial fan-made software. It is not affiliated with TC-Helicon, GoXLR, Elgato, or OBS Studio.

The public build is generic. Sampler pads start empty. Profiles come from the GoXLR Utility on the PC that runs the app. Nothing in the download depends on one person's samples, scripts, or folders.

## See it move

Faders, live meters, and the one-click return to the official app:

![Faders, meters, and one-click restore](docs/media/faders-restore.gif)

[Download the MP4](docs/media/faders-restore.mp4)

The short install guide shipped beside the app is [docs/INSTALL.md](docs/INSTALL.md). The clip was recorded from the sanitized 1.0.1 build in demo mode. The profiles are the built-in demo names. No personal samples or account data are shown.

## Features

- Home, Mixer, Routing, Effects, Sampler, Stream Deck, Lighting, Profiles, and Settings in one window.
- Vector mixer with draggable faders, mute buttons, and live level meters.
- Routing matrix for headphones, broadcast mix, stream mix, line out, and chat mic.
- Sampler banks A, B, and C. Pads start empty. Load your own WAV, MP3, OGG, M4A, or FLAC, or hold an empty pad to record from the microphone.
- On-screen Stream Deck that works with no Stream Deck hardware and with no Elgato app.
- Official-app mode on every launch. Pro X takes control at startup only if **Take control when Pro X starts** is on, and a 3-second notice can cancel that.
- One-click switch between Pro X control and the official GoXLR app. `Ctrl+Alt+Shift+G` restores the official app even if the window is minimized.
- System check that notices apps installed before or after Pro X, and unlocks features without a restart.
- Panic restore helpers in the app folder if control needs to be handed back from outside the window.
- Settings, logs, layout, and your own samples stay in `%APPDATA%\GoXLR-ProX`.
- No telemetry. Mixer control talks to GoXLR Utility on `127.0.0.1`. A web page opens only when you click **Get it** or another link button.
- Every clickable control is listed in [CLICK-MAP.md](CLICK-MAP.md). Auto Gain is disabled until the official GoXLR App can provide it.

## Requirements

Windows 10 or Windows 11, 64-bit.

| Software | Needed for | If it is missing |
| --- | --- | --- |
| Official TC-Helicon GoXLR app and drivers | Official-app mode and one-click restore | Pro X still opens. Official mode stays read-only until the app is installed. |
| GoXLR Utility | Pro X takeover and full mixer control | The title-bar button stays disabled with **Requires GoXLR Utility**. |
| Elgato Stream Deck app | Optional. The on-screen deck works without it | **Auto Detect** reports that nothing was found. |
| OBS Studio | Optional. Only an OBS action needs it | That action stays disabled with **Requires OBS**. |

The official GoXLR app and GoXLR Utility cannot both own the mixer. Pro X starts in official-app mode and switches only when you ask. Closing Pro X while it holds control restores the official app first.

Pro X does not download or install these programs.

- Official GoXLR app: https://www.tc-helicon.com/downloads.html
- GoXLR Utility: https://github.com/GoXLR-on-Linux/goxlr-utility/releases
- Elgato Stream Deck: https://www.elgato.com/us/en/s/downloads
- OBS Studio: https://obsproject.com/

## Quick start

1. Download `GoXLR-ProX-Setup-1.0.5.exe`, `GoXLR-ProX-1.0.5-win-x64.zip`, or `GoXLR-ProX-Portable-1.0.5.exe` from the release page.
2. Check the SHA-256 of the file you downloaded against the published list.
3. Install the official GoXLR drivers and app if you want official-app mode and restore.
4. Install GoXLR Utility if you want Pro X to control the mixer.
5. Start GoXLR Pro X. The first launch opens **System check**.
6. Use **Get it** for anything missing, install it, then return to Pro X. Click **Continue**.
7. Stay in official-app mode, or press the title-bar button when you want Pro X control. The first switch asks once.

### Installer

Run `GoXLR-ProX-Setup-1.0.5.exe`. It installs for the current user and adds a Start Menu shortcut. If a desktop shortcut already points at GoXLR Pro X, the installer reuses that shortcut. If the GoXLR Pro X name is free, it creates that shortcut. If that name is taken by a shortcut that points somewhere else, the installer leaves it unchanged and uses a free name instead. You can change the install folder.

### Portable zip

Unzip `GoXLR-ProX-1.0.5-win-x64.zip` and run the app from that folder. Keep the restore helpers in the same folder.

### Portable exe

Run `GoXLR-ProX-Portable-1.0.5.exe`. It unpacks to a temporary folder and does not install shortcuts.

### Uninstall

The uninstaller removes the program. It asks whether to delete `%APPDATA%\GoXLR-ProX`. Official GoXLR files are left alone. It asks for a reboot only when a file is still locked and has been scheduled for removal on the next restart.

## SmartScreen warning

This build is unsigned. Windows SmartScreen may say that Windows protected your PC.

1. Confirm the file name and the SHA-256 match the release page.
2. Choose **More info**.
3. Choose **Run anyway** only if both checks match.

If the hash does not match, delete the file and download it again from the release page.

## System check

![System check with official app running, Utility and Stream Deck not found, and OBS installed](docs/images/system-check.png)

The first launch opens System check. You can reopen it later from **Settings**.

Each row shows **Installed (version)**, **Running**, or **Not found**:

- GoXLR driver and official TC-Helicon app, required for official mode
- GoXLR Utility, required for Pro X takeover
- Elgato Stream Deck app, optional
- OBS Studio, optional

**Get it** opens the official download page in your browser. **Re-check** scans again. While the screen is open, Pro X also checks every few seconds and when the window regains focus. After you install something, the matching features unlock without restarting Pro X or rebooting.

You can install the other apps before Pro X or after it. If you uninstall one while Pro X is open, the next check disables the features that need it. If Utility is installed but its daemon is not running, System check says so, and Pro X can start the daemon when you choose Pro X control.

The screenshot above is a fixture used for the docs capture: official app running, Utility and the Stream Deck app not found, OBS installed. A real PC shows the versions installed there.

## Safety and back path

Every launch starts in official-app mode. A saved Pro X control mode does not take over by itself. **Settings** has **Take control when Pro X starts**, off by default. If that option is on, Pro X shows a 3-second notice with **Cancel** before it takes control.

The title-bar button switches control. The first switch to Pro X control asks once. That switch closes only `GoXLR App.exe`. It does not close `GoXLRAudioCplApp`, and it does not touch the audio driver.

Press `Ctrl+Alt+Shift+G` or the title-bar button to give control back to the official app. The hotkey works even if the Pro X window is minimized.

Closing the window, choosing tray **Quit**, or otherwise exiting while Pro X holds control runs that same restore before Pro X exits: the Utility daemon stops, the official GoXLR App opens again, and its update popup is dismissed. The tray stays up until that restore finishes, so a tray refresh cannot cancel the restore. Windows shutdown, logoff, or a process exit signal does the same restore on a best-effort basis.

If audio control is stuck, run `GoXLR-Panic-Restore.exe`, `GoXLR-Panic-Restore.vbs`, or `GoXLR-Panic-Restore.cmd` from the app folder. Panic finds the official app on this PC, stops the Utility daemon, and asks Pro X to close. It does not touch the driver.

Uninstall removes Pro X. It stops `goxlr-daemon.exe` only when Pro X started that daemon. A Utility you started yourself stays running. Official GoXLR files stay on the PC.

## Control

Every launch starts in official-app mode unless **Take control when Pro X starts** is on.

The title-bar button switches control. The first switch to Pro X control asks once. That switch closes only `GoXLR App.exe`. It does not close `GoXLRAudioCplApp`, and it does not touch the audio driver. Press `Ctrl+Alt+Shift+G` or the title-bar button to give control back to the official app.

If Utility is installed and the daemon is stopped, Pro X starts `goxlr-daemon.exe` from the Utility folder it finds on this PC. It looks in the registry, the usual Program Files and Local AppData folders, and PATH.

Panic restore: run `GoXLR-Panic-Restore.exe`, `GoXLR-Panic-Restore.vbs`, or `GoXLR-Panic-Restore.cmd` from the app folder. Panic finds the official app on this PC, stops the Utility daemon, and asks Pro X to close. It does not touch the driver.

## Stream Deck buttons

The default layout ships with the app. **Edit Layout** can change it. Keys that need Pro X control stay disabled in official-app mode, with the tooltip **Requires Pro X control**. Sampler and FX keys stay disabled on a GoXLR Mini, with the tooltip **Requires a full GoXLR**.

| Button | What it does | What it needs |
| --- | --- | --- |
| Mic Mute | Toggles mute on the Mic channel | Pro X control |
| Cough | Toggles cough mute | Pro X control |
| Chat | Toggles mute on the Chat channel | Pro X control |
| Music | Toggles mute on the Music channel | Pro X control |
| Game | Toggles mute on the Game channel | Pro X control |
| Bank | Steps to the next sampler bank, highlights that bank, and shows **Bank X selected.** | A full GoXLR and Pro X control |
| Intro | Plays the sound on bank A, top-left pad, if you loaded one | A full GoXLR, Pro X control, and a file on that pad |
| Stop | Stops sampler playback | A full GoXLR and Pro X control |
| Record | Starts or stops a microphone recording onto bank A, top-right pad | A full GoXLR and a microphone. OBS is not required |
| Profile | Steps to the next profile from your Utility profile list | Pro X control and at least one profile |
| System | Toggles System mute. If that channel has no mute control, it sets System volume to 0 and restores the previous volume on the next press | Pro X control |
| Lights | Opens the Lighting page | The Pro X window |
| FX | Toggles the FX section | A full GoXLR and Pro X control |
| Folder | Opens the second page of keys | The Pro X window |
| Multi | Runs cough, then stops sampler playback | Pro X control |
| Auto Detect | Looks for a Stream Deck and says so when none is found | Nothing. The on-screen deck keeps working |
| Edit Layout | Opens the key editor | Nothing |

Page 2 keys:

| Button | What it does | What it needs |
| --- | --- | --- |
| Back | Returns to the Home page | The Pro X window |
| Route | Turns on the Music to Headphones route | Pro X control |
| Hotkey | Sends the saved hotkey, default `Ctrl+Shift+M` | Windows |
| Open | Opens https://www.tc-helicon.com in the browser | A click on that key |
| Assign | Assigns fader A to Mic | Pro X control |

An optional OBS record action stays disabled with **Requires OBS** until OBS Studio is detected. An optional Stream Deck plugin action stays disabled until the Elgato Stream Deck app is detected. No Elgato plugin is required for the on-screen deck.

If the Elgato Stream Deck app is running, Pro X leaves the physical deck to that app and keeps the on-screen deck available. A physical deck is used directly only when the Elgato app is not running and a compatible device can be opened.

## FAQ and troubleshooting

**The window opens, but the mixer does not move.**  
Open **Settings**, then **System check**. Install GoXLR Utility if it is missing, then choose Pro X control. Official-app mode is read-only on purpose.

**The title-bar button says Requires GoXLR Utility.**  
Utility is not installed, or Pro X has not detected it yet. Use **Get it**, install Utility, then **Re-check**. You do not need to restart Pro X.

**Utility is installed, and System check says the daemon is not running.**  
Choose Pro X control. Pro X can start `goxlr-daemon.exe` from the Utility folder it finds.

**I installed Utility after Pro X was already open.**  
Return to the System check screen or focus the Pro X window. Detection runs again, and the takeover button enables when Utility is ready.

**Auto Detect says no Stream Deck was found.**  
That is expected when no deck is connected, or when the Elgato app already owns the deck. The on-screen deck still works.

**A sampler pad is empty.**  
The public build ships with empty pads. Right-click a pad and load your own audio file.

**Intro does nothing.**  
Load a sound onto bank A, top-left, then press Intro again.

**Record did not start.**  
Record needs a full GoXLR and a microphone Windows can open. It does not need OBS.

**An OBS key says Requires OBS.**  
Install OBS Studio, then return to Pro X. The key enables after the next detection pass.

**SmartScreen blocked the download.**  
See [SmartScreen warning](#smartscreen-warning). Run the file only after the SHA-256 matches.

**Audio control is stuck.**  
Press `Ctrl+Alt+Shift+G`, or run Panic Restore from the app folder. Then start the official GoXLR app if it is not already open.

**Where are my settings?**  
`%APPDATA%\GoXLR-ProX`

**Does Pro X send usage data?**  
No. It does not include telemetry. The only network use is local control of GoXLR Utility on `127.0.0.1`, plus a browser page when you click a link button.

## Unofficial software

GoXLR Pro X is unofficial fan-made software. It is not affiliated with, endorsed by, or supported by TC-Helicon or GoXLR. GoXLR and TC-Helicon are trademarks of their owners. Elgato and Stream Deck are trademarks of Corsair. OBS Studio is a trademark of the OBS Project.

Do not bundle or redistribute the official TC-Helicon app with this project. Install that app from TC-Helicon.

## License and credits

GoXLR Pro X is released under the [MIT License](LICENSE).

Made by Eli Barnes · [elibarnes77.com](https://elibarnes77.com)

Third-party components are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md):

- GoXLR Utility, used when you install it separately, MIT License
- Electron, MIT License
- Chromium, included with Electron
- Inter font, SIL Open Font License 1.1
- ws, MIT License
