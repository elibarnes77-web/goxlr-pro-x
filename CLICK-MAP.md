# GoXLR Pro X click map

Every clickable control in the 1.0.5 window, the tray menu, and the title bar. Demo mode is the automated check. A real GoXLR check is separate.

"Needs" is what must be present for the control to do its mixer job. When that is missing, the control stays visible and shows a notice or a tooltip instead of doing nothing.

## Title bar

| Element | Page | What it does | Needs |
| --- | --- | --- | --- |
| Pro X control / Official app | Title bar | Switches between Pro X control and the official GoXLR App | GoXLR Utility to take control. Disabled with **Requires GoXLR Utility** when Utility is missing |
| Minimize | Title bar | Minimizes the window | Nothing |
| Maximize | Title bar | Maximizes or restores the window | Nothing |
| Close | Title bar | Closes the window. If Pro X holds control, it restores the official app before exit | Nothing |
| Drag strip | Title bar | Moves the window | Nothing |

The status pill is a label, not a button. The window has no dropdown menus. Lighting uses a colour field. Settings and the Stream Deck editor use text fields.

## Tabs

| Element | Page | What it does | Needs |
| --- | --- | --- | --- |
| Home | Nav | Shows the mixer skin. If Home is already open, the notice says so | Nothing |
| Mixer | Nav | Opens the mixer fader panel | Nothing |
| Routing | Nav | Opens routing shortcuts. The full matrix stays on Home | Nothing |
| Effects | Nav | Opens effect toggles. On a Mini, the notice says **Requires a full GoXLR for Effects.** | Full GoXLR for the effect controls |
| Sampler | Nav | Opens sampler pads. On a Mini, the notice says **Requires a full GoXLR for the sampler.** | Full GoXLR for the sampler |
| Stream Deck | Nav | Opens the key editor | Nothing |
| Lighting | Nav | Opens the global colour picker | Nothing |
| Profiles | Nav | Opens profile and mic-profile lists | Nothing |
| Settings | Nav | Opens connection settings and System check | Nothing |
| Home (panel) | Any overlay | Returns to the Home skin | Nothing |

## Home

| Element | Page | What it does | Needs |
| --- | --- | --- | --- |
| Profile slots | Home | Loads that profile and shows which profile loaded | Pro X control for the mixer command. In demo mode the demo profile changes |
| New profile | Home | Asks for a name and creates a profile | Pro X control outside demo mode |
| Export profile | Home | Writes a copy into this app's exports folder | Nothing |
| Channel name and Mute | Home | Mutes or unmutes Mic, Music, Chat, Game, or System | Pro X control outside demo mode |
| Fader | Home | Drag or scroll wheel sets volume 0-255. A click that does not move the fader does not rewrite the mixer | Pro X control outside demo mode |
| Reverb, Pitch, Echo, Gender | Home | Drag, scroll wheel up or down, or double-click sets the effect amount. Gender uses the Utility style range: Narrow -12..12, Medium -25..25, Wide -50..50. The wheel moves to the next encoder step that changes the displayed amount | Full GoXLR and Pro X control outside demo mode |
| Preset 1-6 | Home | Selects that effect preset and shows which preset is selected | Full GoXLR and Pro X control outside demo mode |
| Megaphone, Robot, Hardtune, FX | Home | Toggles that effect | Full GoXLR and Pro X control outside demo mode |
| Bank A, B, C | Home | Selects the sampler bank and shows which bank is selected | Full GoXLR and Pro X control outside demo mode |
| Sampler pad | Home | Press plays a loaded sound. A short press on an empty pad says there is no sound. Hold an empty pad to record. Right-click opens Choose file | A loaded sound to play. Recording needs a microphone. Full GoXLR |
| Clear | Home | Stops playback and arms Clear. The next pad press clears that pad | Full GoXLR |
| Cough | Home | Toggles cough mute | Pro X control outside demo mode |
| Routing cell | Home | Toggles that input to that output | Pro X control outside demo mode |
| Noise Gate | Home | Turns the gate on or off | Pro X control outside demo mode |
| Compressor | Home | Turns the compressor on or off by restoring or clearing the threshold | Pro X control outside demo mode |
| De-Esser | Home | Turns the de-esser on or off by restoring or clearing the amount | Pro X control outside demo mode |
| EQ | Home | Turns EQ on or off by restoring or clearing the band gains | Pro X control outside demo mode |
| Auto Gain | Home | Disabled. Tooltip: **Requires the official GoXLR App** | Official GoXLR App. Utility has no Auto Gain command |
| Stream Deck toggle | Home | Turns the on-screen deck on or off | Nothing |
| Stream Deck model | Home | Cycles the model label and shows the selected model | Nothing |
| Deck keys 1-15 | Home | Runs the assigned action. An empty key is disabled with **No action assigned**. Bank steps to the next sampler bank, highlights it, and shows **Bank X selected.** | Depends on the action. Control actions need Pro X control. Sampler and FX need a full GoXLR. OBS actions need OBS |
| Auto Detect | Home | Looks for a Stream Deck and shows the result | Nothing. Says so when none is found |
| Edit Layout | Home | Opens the Stream Deck editor | Nothing |

## Overlay pages

| Element | Page | What it does | Needs |
| --- | --- | --- | --- |
| Mixer fader and Mute | Mixer | Same volume and mute actions as Home, including Console, Line In, and Sample | Pro X control outside demo mode |
| Input to Headphones | Routing | Toggles that Headphones route | Pro X control outside demo mode |
| Effect buttons | Effects | Toggles Megaphone, Robot, Hardtune, or FX | Full GoXLR |
| Sampler pad and Clear | Sampler | Same pad and Clear actions as Home. Each pad shows its sound name, or the pad name when it is empty | Full GoXLR |
| Action, key, Save key | Stream Deck | Selects a key, assigns an action, and saves the title, action, icon, and state. Selecting the current key says it is already selected. Saving shows **Saved key N.** | Nothing |
| Global colour | Lighting | Sets the global light colour and shows **Global colour set to** that colour | Pro X control outside demo mode |
| Profile and mic profile | Profiles | Loads that profile and shows which one loaded | Pro X control outside demo mode |
| Save profile | Profiles | Saves the current profile and shows **Profile saved.** | Pro X control outside demo mode |
| Export a copy | Profiles | Same export as Home | Nothing |
| Take control when Pro X starts | Settings | Off by default. When on, the next launch shows a 3-second notice with **Cancel** before Pro X takes control | Nothing |
| Save connection settings | Settings | Saves host, port, and restore hotkey, then shows **Connection settings saved.** An invalid host, port, or hotkey is not saved and the notice says what to enter | Nothing |
| Open this app's folder | Settings | Opens this app's data folder and shows **Opened this app's folder.** | Nothing |
| Copy official profiles | Settings | Copies official profiles into this app and reports the result | Official profile folder, otherwise a clear message |
| Show connection help | Settings | Shows the demo connection banner again and says **Connection help is showing.** | Nothing |
| System check | Settings | Opens System check | Nothing |
| Get it | System check | Opens the official download page for a missing app and shows **Opened the download page.** | Shown only when that app is missing |
| Re-check | System check | Scans again and shows **System check updated.** | Nothing |
| Continue | System check | Marks setup seen and returns Home | Nothing |

## Banner, notice, and dialogs

| Element | Page | What it does | Needs |
| --- | --- | --- | --- |
| Retry | Demo banner | Rechecks the Utility connection and says whether demo mode is still active | Shown in demo mode until dismissed |
| Full / Mini | Demo banner | Switches the demo device and shows which device is selected | Demo mode |
| Dismiss | Demo banner | Hides the banner and says **Connection help hidden.** | Nothing |
| Back to official app | Notice | Restores the official app after a failed takeover | Shown after a failed takeover |
| Cancel | Notice | Cancels the launch takeover and stays with the official app | Shown during the 3-second launch notice |
| Choose file | Pad menu | Opens the sound picker for that pad. If the picker closes with no file, the notice says **Sound picker closed.** | Right-click a pad |
| Take control / Use official app | Confirm dialog | Answers the takeover prompt | Shown when takeover needs confirmation |

## Tray

| Element | Page | What it does | Needs |
| --- | --- | --- | --- |
| Switch to Official app / Switch to Pro X control | Tray | Same switch as the title-bar button | GoXLR Utility to take control |
| Restore official app now | Tray | Stops the Utility daemon Pro X started and opens the official app | Nothing |
| Show Pro X | Tray | Shows and focuses the window | Nothing |
| Quit | Tray | Quits Pro X. If Pro X holds control, it restores the official app before exit | Nothing |
| Tray icon click | Tray | Shows and focuses the window | Nothing |

## Default Stream Deck keys

| Key | What it does | Needs |
| --- | --- | --- |
| Mic Mute, Chat, Music, Game, System | Toggles that mute | Pro X control |
| Cough | Toggles cough mute | Pro X control |
| Bank | Selects the next sampler bank | Pro X control and a full GoXLR |
| Intro | Plays bank A top left | A sound on that pad |
| Stop | Stops sampler playback | Full GoXLR |
| Record | Starts or stops recording onto bank A top right | Microphone and a full GoXLR |
| Profile | Loads the next profile | Pro X control |
| Lights | Opens Lighting | Nothing |
| FX | Toggles FX | Pro X control and a full GoXLR |
| Folder | Opens the second deck page | Nothing |
| Multi | Runs cough, then stop | Pro X control |
| Back | Returns to the previous deck page | A folder page |
| Route | Folder page | Turns that Headphones route on | Pro X control |
| Hotkey | Folder page | Sends the saved hotkey and shows which hotkey was sent | Windows, for the keys to reach another app |
| Open | Folder page | Opens the saved link and shows **Opened the link.** | Nothing |
| Assign | Folder page | Assigns that fader to the saved channel and shows the assignment | Pro X control |
| Empty key | Folder page | Disabled. Tooltip: **No action assigned** | Assign an action in Edit Layout |
