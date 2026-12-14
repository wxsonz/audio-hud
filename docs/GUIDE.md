# audio-hud

A live visualizer for whatever music is playing: spectrogram, loudness, stereo, rhythm and key.

![audio-hud on test audio: spectrogram, stereo radar, loudness, rhythm, tone, balance, stereo width and harmony](screenshot.png)

It sits under Spotify, and works with any player.

## Install and run

### Windows
Needs Microsoft Edge (audio-hud opens its window in it).

1. Download the ZIP from the [GitHub Releases page](https://github.com/wxsonz/audio-hud/releases) and extract it.
2. Double-click `install.cmd`. It fetches a portable Node, builds `win\hudcap.exe`, adds an **audio-hud** shortcut to the Start menu and the desktop, asks whether to start it when you sign in, and starts it.
3. Next time, start it from the Start menu or the desktop.
4. To quit, right-click the tray icon and choose Quit audio-hud.
5. To remove it, run `win\uninstall.cmd`. No admin rights are needed, and nothing is installed system-wide.

Windows support has not been tested since the rewrite. Reports are welcome.

### Linux
Needs Node 26 or newer, PipeWire, D-Bus and a Chromium-family browser. `./audio-hud check` lists what is missing and how to install it.

```sh
./audio-hud              # the window, tapping the track (before Easy Effects)
./audio-hud heard        # what reaches the speakers
./audio-hud SINK         # any other sink, by name
./audio-hud check        # list what is missing, then exit (0 = all there)
./audio-hud serve        # the server alone, no window (for the Spotify pane)
./audio-hud dev          # for developers: restarts the server when a server file changes
```

- A second start opens the window of the running server instead of starting another.
- If port 7787 is taken, the next ports are tried. To choose a port, set `PORT=`.
- The browser is the first of chromium, chrome, brave or edge on the PATH. To pick one, set `AUDIO_HUD_BROWSER=/path/to/browser ./audio-hud`.
- Close the window (or press Ctrl+C) to stop.
- A window opened with `?only=spotify` in its address (the Spotify pane of tui-hud is) listens to that app alone, whatever the source picker of another window chose: its own picker shows the choice and cannot change it, and the place's saved sources stay as they were. Several apps: `?only=spotify,mpv`.

`./install.sh` adds an **audio-hud** entry to the app menu, with a "what you hear" action.
`./install.sh --autostart` also starts it when you sign in.
`./install.sh --uninstall` removes both entries.

## What am I looking at

The top strip is the track lane: the whole track as a waveform, with the part you have played brighter, the loudness numbers, the title, the artist and the key.

Below it are the modules. Each one can be shown or hidden, moved and resized.

- **spectrogram**: frequencies over time. Hover for Hz, note and dB.
- **stereo radar**: where each band sits in the stereo field: left or right, phase and level.
- **loudness**: loudness over time (momentary, short-term and integrated), loudness range, true peak and the dynamics numbers.
- **rhythm**: the onset function, tempo votes and the beat pulse.
- **rhythm necklace**: one bar per layer on a circle, with named patterns and Euclidean rhythms.
- **tone**: the long-term spectrum against pink noise, with tilt, centroid and bandwidth.
- **balance**: eight bands against pink noise.
- **stereo width**: how much of each band is side (stereo) signal, and the mono bass.
- **harmony**: the circle of fifths with the chroma, the chord and the key.
- **chord functions**: roman numerals, coloured tonic, subdominant or dominant, and named progressions.
- **scale · mode**: the scale degrees the track uses, and the mode (Dorian, Mixolydian and so on).
- **track radar** (nerd mode): six axes, each a percentile against your own play log.
- **chain** (nerd mode, Linux with Easy Effects): the Easy Effects stack and its measured curve.

## Using it

- Hover over anything to see its value and what it means.
- Press `?` for the list of keys.
- Right-click the window, or click the ☰ button, to open the menu.
- Drag a module by its middle to move it: dropping on the centre of another module swaps them, dropping on its edge splits it.
- Drag a module's edge to resize it.
- `n` cycles the detail level: visuals, then numbers, then numbers and visuals.
- `1` to `4` switch between the four layouts: mix, theory, groove and everything.
- `g` changes how the modules are stacked in lines, `v` changes the stack direction, and `R` resets the layout. When a line is too crowded for its modules, the page uses one more line by itself.
- The look (palette, contrast, tilt, gain, smoothing and band alignment) and the layouts are shared by every window of a place: change the look in the app window and the Spotify pane follows. Everything starts in the place `main`. For a window with its own arrangement and settings (a second monitor), start it with `./audio-hud --place desk2`, or use the place items at the end of the menu's layout column (a new place starts as a copy of the current one). The detail level stays per window.
- When the server restarts, open pages reload themselves, so the Spotify pane picks up new code too.
- The spectrogram's colours come from your terminal theme. By default they are evened out, so brightness climbs steadily with loudness on any theme; choose `contrast: as the theme` in the menu to use the theme's colours exactly as they are.
- Right-click the tone or balance module to set its smoothing: fast (the default: about half a second, so a change shows within a second or two) or off (every value as it is measured, with no averaging: choppy, but nothing lags).
- Right-click the spectrogram for "bands aligned in time": a hit is drawn as one upright stroke, about 0.1 s later, instead of a slanted one whose top leads; off by default.
- Right-click the radar for "left–right map": beside or under the rings, each band is a dash placed by where it sits between the speakers and by its pitch; off by default, per window.

## Troubleshooting

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md). To report a bug, see the same page.

## Privacy

Everything runs on your machine. The server listens on 127.0.0.1 only, and audio-hud does not send your music or your listening history anywhere. The Windows installer downloads a portable Node from nodejs.org once, during install. The one request audio-hud itself makes is a check for a newer release on GitHub, at most once a day while the window is open, sending nothing but the name `audio-hud`; turn it off in the menu (`check for updates`) or with `AUDIO_HUD_NO_UPDATE_CHECK=1`. Copy diagnostics (menu or `D`) leaves out the track title and artist.

## For developers

Read [AGENTS.md](../AGENTS.md) first. The product rules are in [PLAN.md](../PLAN.md), and the design decisions are in `decisions/`.

```sh
npm install      # once: typescript and @types/node (dev only; there are no runtime dependencies)
npm run check    # typecheck, arch, build, test, size, style
```

## License
[MIT](../LICENSE)
