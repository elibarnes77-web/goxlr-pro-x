# GoXLR Pro X 1.0.5

GoXLR Pro X is a separate Windows control window for a TC-Helicon GoXLR or GoXLR Mini. It is unofficial fan-made software and is not affiliated with TC-Helicon or GoXLR.

The public download is meant for any PC. It does not depend on one person's samples, scripts, Stream Deck profile, or install folders.

## What you need

Windows 10 or Windows 11, 64-bit.

| Software | Needed for | If it is missing |
| --- | --- | --- |
| Official TC-Helicon GoXLR app and drivers | Official-app mode and one-click restore | Pro X still opens. Official mode stays read-only until the app is installed. |
| GoXLR Utility | Pro X takeover and full mixer control | The title-bar button stays disabled with **Requires GoXLR Utility**. |
| Elgato Stream Deck app | Optional. The on-screen deck works without it | Auto Detect reports that nothing was found. |
| OBS Studio | Optional. Only an OBS action needs it | That action stays disabled with **Requires OBS**. |

Pro X does not download or install these programs. **Get it** opens the official download page in your browser, and only when you click it.

- Official GoXLR app: https://www.tc-helicon.com/downloads.html
- GoXLR Utility: https://github.com/GoXLR-on-Linux/goxlr-utility/releases
- Elgato Stream Deck: https://www.elgato.com/us/en/s/downloads
- OBS Studio: https://obsproject.com/

The official GoXLR App and GoXLR Utility cannot both own the mixer.

## Setup

1. Install the official GoXLR drivers and app if you want official-app mode and restore.
2. Install GoXLR Utility if you want Pro X to take control.
3. Start GoXLR Pro X. The first launch opens **System check**.
4. Each row shows **Installed (version)**, **Running**, or **Not found**.
5. Use **Get it** for anything missing, install it, then return to Pro X. **Re-check**, the open System check screen, and window focus all detect the new app. You do not need to restart Pro X or reboot.
6. Click **Continue**. You can reopen System check later from **Settings**.

You can install the other apps before Pro X or after it. If you uninstall one while Pro X is open, the next check disables the features that need it. If Utility is installed but its daemon is not running, System check says so, and Pro X can start the daemon when you choose Pro X control.

## Install

- Installer: run `GoXLR-ProX-Setup-1.0.5.exe`. It installs for the current user and adds a Start Menu shortcut. If a desktop shortcut already points at GoXLR Pro X, the installer reuses that shortcut. If the GoXLR Pro X name is free, it creates that shortcut. If that name is taken by a shortcut that points somewhere else, the installer leaves it unchanged and uses a free name instead.
- Portable zip: unzip `GoXLR-ProX-1.0.5-win-x64.zip` and run the app from that folder. Keep the restore helpers in the same folder.
- Portable exe: run `GoXLR-ProX-Portable-1.0.5.exe`. It unpacks to a temporary folder and does not install shortcuts.

This build is unsigned. Windows SmartScreen may warn before the first launch. Choose **More info**, then **Run anyway**, only if you downloaded the file from the published release page and the SHA-256 matches.

Uninstall removes the program. It asks whether to delete `%APPDATA%\GoXLR-ProX`. Official GoXLR files are left alone. It asks for a reboot only when a file is still locked and has been scheduled for removal on the next restart.

## Control

Every launch starts in official-app mode. Pro X does not take over the mixer by itself. **Take control when Pro X starts** is off by default. If you turn it on, a 3-second notice lets you cancel before Pro X takes control. Closing Pro X while it holds control restores the official app before exit, including when the window close button is used.

The title-bar button switches control. The first switch to Pro X control asks once. That switch closes only `GoXLR App.exe`. It does not close `GoXLRAudioCplApp` and it does not touch the audio driver. Press `Ctrl+Alt+Shift+G` or the title-bar button to give control back to the official app.

The first switch to Pro X control can take up to about 10 seconds while Utility starts, and the title bar shows Taking over. Later switches reuse a healthy Utility daemon and stay fast. If takeover fails, Pro X stops the daemon it started and opens the official app again.

If Utility is installed and the daemon is stopped, Pro X starts `goxlr-daemon.exe` from the Utility folder it finds on this PC. If that daemon is already running and healthy, Pro X reuses it. If it is running but not answering, Pro X restarts it. It looks in the registry, the usual Program Files and Local AppData folders, and PATH. It does not use a saved username path.

Panic restore: run `GoXLR-Panic-Restore.exe`, `GoXLR-Panic-Restore.vbs`, or `GoXLR-Panic-Restore.cmd` from the app folder. Panic finds the official app on this PC, stops the Utility daemon, and asks Pro X to close. It does not touch the driver.

## Mixer, sampler, and Stream Deck

The Home screen is a vector layout. Drag a fader, use the scroll wheel, and press mute. Sampler pads start empty. Right-click a pad to load your own WAV, MP3, OGG, M4A, or FLAC file. Hold an empty pad to record from the microphone into this app's folder. Record does not need OBS.

The on-screen Stream Deck works with no Stream Deck hardware and with no Elgato app. **Auto Detect** looks for a deck and says so when none is found. **Edit Layout** opens the key editor. The default keys are Mic Mute, Cough, Chat, Music, Game, Bank, Intro, Stop, Record, Profile, System, Lights, FX, Folder, and Multi.

Every clickable control is listed in `CLICK-MAP.md` beside the app. Auto Gain stays disabled with **Requires the official GoXLR App**. An unassigned Stream Deck key stays disabled with **No action assigned**.

Keys that need Pro X control stay disabled in official-app mode. Sampler and FX keys stay disabled on a GoXLR Mini. An optional action that needs OBS or the Stream Deck app stays disabled until that app is found.

No Elgato plugin is required. If the Elgato Stream Deck app is running, Pro X leaves the physical deck to that app and keeps the on-screen deck available. A physical deck is used directly only when the Elgato app is not running and a compatible device can be opened.

## Files and privacy

Settings, logs, Stream Deck layout, and your own samples stay in:

`%APPDATA%\GoXLR-ProX`

Pro X does not send telemetry. It opens a web page only when you click **Get it** or another link button. Mixer control talks to GoXLR Utility on `127.0.0.1`.

## If something does not connect

- Open **Settings**, then **System check**.
- Plug the GoXLR in over USB.
- Install GoXLR Utility, then choose Pro X control.
- If audio control is stuck, run Panic Restore.

Made by Eli Barnes · elibarnes77.com
