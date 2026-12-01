# audio-hud

A live analysis strip that sits under Spotify (or any player). It shows a multi-resolution spectrogram, a 360°
stereo radar, EBU R128 loudness, rhythm, tone, balance, stereo and harmony. Every word on screen has the number
and the rule behind it (hover over it), and `n` switches every tile to its numbers.

<!-- screenshot: docs/screenshot.png -->

No runtime dependencies: plain TypeScript (type-stripped by Node), DOM, canvas and `node:` built-ins only. To work on it: `npm install` (TypeScript and the Node types, dev only), then `npm run check`.

Run: `./audio-hud` (Linux) or `.\audio-hud.ps1` (Windows)
Check everything: `npm run check`
Layout: see [AGENTS.md](AGENTS.md): `server/`, `ui/`, `dsp/`, `shared/`, `lib/`, one job per folder, each with a `CONTRACT.md`. The code is being moved there from the four flat files (`server.ts dsp.ts hud.ts worker.ts`); the cards are in `team/`.

## Requirements
- **Linux:** PipeWire (`pw-record`, `pw-metadata`, `pactl`), Node 24 or newer, Chromium (the window is a
  Chromium app window). Track info comes from MPRIS, so Spotify or any MPRIS player works; Easy Effects is optional.
- **Windows 10 2004+:** PowerShell 5 and Edge. `win\setup.ps1` fetches a portable Node and compiles the capture
  helper with the C# compiler built into Windows (no admin, nothing installed system-wide).

## Run
Linux:
```
./audio-hud          # tap "track": before Easy Effects, the player's volume added back
./audio-hud heard    # tap "heard": what reaches the speakers
./audio-hud SINK     # any other sink by name
./audio-hud serve    # the server alone (http://127.0.0.1:7787), e.g. to embed the page with ?embed=1
./install.sh         # adds audio-hud.desktop to the app menu (re-run if the folder moves)
```
Windows:
```
powershell -ExecutionPolicy Bypass -File win\setup.ps1   # once: portable Node + hudcap.exe
.\audio-hud.ps1                                          # everything that plays (WASAPI loopback)
```
Close the window (or Ctrl+C) to stop. Press `?` in the window for every key. `PORT` changes the port (default 7787).

## Tests
```
npm test             # every folder's tests
npm run golden       # what the old code produced, pinned byte for byte (tests/golden)
node --test test/    # the old tests: EBU Tech 3341/3342, true peak, tempo, key, theory, transfer curve
```

## Using it
**Layouts.** There are 13 visualizers, including three for music theory: chord functions, scale/mode and a rhythm
necklace.
- `1`–`4` switch layout: mix · theory · groove · everything.
- `s` (or double-click) swaps the focused one.
- `H`/`L` moves it, or drag it onto another module.
- `+` and `x` add and remove; `<` and `>` change the width.
- Right-click anywhere for every control (with its key shown); right-click a visualizer for its own actions.
- `f` picks sources: listen to one app (only Spotify), several, or all but some (not Discord). Your playback isn't
  rerouted; the HUD just adds its own links to those apps.
- Everything is saved to `~/.config/audio-hud/layout.json`. Press `?` in the window for all keys.

## How it works
- `server.ts` streams `pw-record` (f32 stereo, 48 kHz) at the graph's default quantum, so it never moves PipeWire's buffer.
  It also publishes Spotify's MPRIS state and PipeWire chain info over SSE, and keeps a play log in
  `~/.local/share/audio-hud/tracks.db`.
- `worker.ts` runs `dsp.ts` on the audio clock, with a hop of 512 samples. The page (`hud.ts`) only draws:
  each canvas only when something it shows changed (at most 60 fps for moving ones, 30 for the rest) while the window is visible (focus doesn't matter), nothing (1 fps at most) when hidden, and 4 fps when idle.
  On KWin it draws nothing while its desktop isn't the current one, unless the Simple Grid effect is open (it tells the server).
- Track stats reset when Spotify changes track. A finished track (30 s or more heard) goes into the log. That log feeds the
  TRACK percentiles, the medians on the balance bars, and the "ghost" lane the next time you play the track.

## Reading the numbers
- Absolute loudness on the `track` tap is what Spotify delivers. If Spotify's "Normalize volume" is on, loud
  masters land near −14 LUFS. Turn it off to see the master's own level.
- PLR, PSR, LRA, width, tempo and key don't depend on gain.

The design contract and the reasons behind it are in [PLAN.md](PLAN.md).
