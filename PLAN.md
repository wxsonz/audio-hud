# audio-hud: industry grade + nerd stats

> The code follows the Code Book: the folder layout is in [AGENTS.md](AGENTS.md), the shared fields in `shared/FIELDS.md`, each folder's behaviours in its `CONTRACT.md`. The product rules 1-4 below stay; the choices that changed the shape are in [decisions/](decisions/).

Rules every change must keep:
1. **Don't disturb the graph.** The HUD must not move PipeWire's quantum. pw-record asks for exactly the
   graph's default quantum (`clock.quantum` from `pw-metadata -n settings 0`, fallback 1024).
2. **Every number names its tap.** `track` = before Easy Effects (monitor of `easyeffects_sink`, else the default
   sink), with Spotify's stream volume added back. `heard` = default sink, no `--target`, so it follows changes.
3. **Audio clock, not frame clock.** All DSP runs in a Worker at a fixed hop of 512 samples. The page only draws, and
   draws only what changed (decision 007: idle draws nothing). While visible, each canvas draws only when it is dirty (its
   data arrived, a glide is still moving, a clock moves it — beat grid, bar playhead, live chord, the lane playhead while
   playing — or input/layout/theme/size changed), capped at 60 fps for moving canvases and 30 fps for 10 Hz-data tiles
   (`FAST_FPS`/`SLOW_FPS`; every vsync on a 240 Hz panel pinned Chromium's GPU process). A canvas that is dirty but not yet due waits on one one-shot timer, not on a frame
   per vsync (decision 010). There is no timer-driven full
   redraw. Hidden: a dirty canvas draws at most once a second. Idle (Spotify not playing and silent): nothing is drawn, no
   frame is requested, the spectrogram holds its last picture, the worker posts nothing and the server runs no timer while no
   page is connected. On KWin it also stops entirely while off screen: the server watches the current desktop
   (`currentChanged` + `getWindowInfo`), and the Simple Grid effect POSTs `/vis?grid=1|0` while its grid is up; pushed to the
   page as SSE `vis`. Pointer/focus overrides.
4. **Tested.** `dsp/` is pure (no DOM). `npm test` runs it against EBU Tech 3341/3342 and synthetic fixtures; `npm run check` runs every gate.

No dependencies: plain TS (type-stripped by the server), DOM, canvas, `node:` built-ins only.

## Files
The folders and what each owns are in [AGENTS.md](AGENTS.md). The ones this page names:

| path | role |
|---|---|
| `server/main.ts` | the server's wiring file. http on 127.0.0.1 (Host header must be `127.0.0.1:PORT`/`localhost:PORT`, else 403); serves `ui/page/index.html` at `/`, the `.ts` modules under `/ui/*`, `/dsp/*`, `/shared/*`, `/lib/*` (type-stripped, decision 003), `/icon.svg`, `/theme`, `/pcm`, `/events` (SSE), `/log`, `/track`, `/library`, `/update` (POST) |
| `dsp/engine/` | `engine_*`: per-sample meters + per-hop spectra/features + slow (0.5 s) tasks; `engine_snapshot()` gives `t_stats` |
| `ui/audio_clock/` | the module worker: fetches `/pcm`, feeds the engine, posts columns/radar/odf/stats/lane/tempo to the page; optional 2nd stream (`heard`) for the Easy Effects transfer curve |
| `ui/main.ts` and `ui/*/` | the page: lane, spectrogram (dB history), radar, tiles, nerd faces, hover, keys, MPRIS track scope, track log |
| `tests/` | `npm test` = `node --test "tests/**/*.test.ts"`; `tests/golden/` pins what the pre-migration code produced |
| `data/theme.json` | the app's own theme, the `app` part of `GET /theme` |

## Server contract (server/)
- `GET /pcm?tap=track|heard|<sink>` runs `pw-record --raw --format f32 --rate 48000 --channels 2 --latency <defaultQuantum>`
  with `-P { stream.capture.sink=true node.name=audio-hud-<tap> node.description=audio-hud-<tap> }`.
  `track` targets `easyeffects_sink` if it exists, else the default sink. `heard` has no `--target`. `<sink>` targets
  that sink. Response headers: `x-tap`, `x-sink` (node name), `x-sink-desc` (description).
- `GET /icon.svg` serves `data/icon.svg` (`image/svg+xml`, unchanged): the page's favicon.
- `POST /update` takes `{check: boolean}`, the page's update setting. `check: false` stops the update check; `true` turns it on again. Any other body is 400.
- Update check (`server/update/`, decision 013): while a page is connected, at most once a day, the server asks `https://api.github.com/repos/wxsonz/audio-hud/releases/latest` (User-Agent `audio-hud`, 5 s timeout, no other data). If `tag_name` is x.y.z and newer than `package.json`'s `version`, it publishes `update` = `{version, url}` (url = the releases page). The last attempt time is kept in `<data>/update.json`. It is off when `AUDIO_HUD_NO_UPDATE_CHECK=1` or the page's setting is off.
- `GET /events` is SSE with these events (`event: <name>\ndata: <json>\n\n`); the update event is replayed like the others:
  - `now` = `{player,status,trackid,title,artist,album,length(s),position(s),at(ms epoch),art}`.
    Sent on change and every 5 s.
    `player` is the chosen MPRIS player: Spotify when it is on the bus, else the one that is Playing, else the first `org.mpris.MediaPlayer2.*` name (re-picked every 3 s while a client listens).
    Source: `gdbus monitor --session --dest <chosen bus name> --object-path /org/mpris/MediaPlayer2`.
    Any `PropertiesChanged`/`Seeked` line triggers a refresh (debounced 50 ms) via
    `busctl --user --json=short call <chosen bus name> /org/mpris/MediaPlayer2 org.freedesktop.DBus.Properties GetAll s org.mpris.MediaPlayer2.Player`; the choice is from `busctl ... org.freedesktop.DBus ListNames`, falling back to the Spotify name when that fails.
    If gdbus exits, respawn it after 3 s. If there is no player, send `{status:"Stopped"}`.
  - `chain` = `{stream:{app,format,rate,channels,volumePct,volumeDb,corked,sink}|null,
    graph:{rate,quantum,defaultQuantum,allowedRates}, sink:{name,desc,format,rate,latencyMs,xruns},
    ee:{present}}`.
    Polled every 2 s (`pw-top -b -n 2` every 6 s for `quantum` and the default sink's ERR = xruns) and sent
    only when it changes. `stream` = the sink-input whose `application.name` matches /spotify/i.
  - On connect, send the latest of both immediately.
- `POST /log` takes `{summary, lane}`, where `summary` has at least `trackid,title,artist,length,played_at`.
  Inserted into `${XDG_DATA_HOME:-~/.local/share}/audio-hud/tracks.db` (`node:sqlite`). Table
  `tracks(id INTEGER PRIMARY KEY, trackid TEXT, title TEXT, artist TEXT, played_at INTEGER, summary TEXT, lane TEXT)`.
- `GET /track?id=<trackid>` returns `{plays, last: summary|null, lane: lane|null}` (most recent play).
- `GET /library?tap=<tap>` returns `{n, fields:{<name>: number[] sorted asc}, tap}`.
  Fields: `I, LRA, TP, PLR, PSR, DR, bpm, centroid, slope, side, onsetRate, low, bal0..bal7` (latest play per trackid, among the plays measured on that tap: rule 2, a percentile never mixes taps). Without `tap`, every play.

## Engine (dsp/engine/)
- 48 kHz stereo; `push(interleaved Float32Array)`. Input gain `setGainDb(db)` (Spotify volume compensation).
- **Per sample**:
  - K-weighting, with 100 ms sub-blocks feeding M (400 ms), S (3 s), I (gated −70/−10) and LRA (Tech 3342), each over at most the last hour (a longer stream drops its oldest values).
  - True peak: the BS.1770 Annex 2 4×12-tap filter, `max(sample, interpolated)`.
  - Sample peak, overs (|x|>1), clips (≥0.9999).
  - DR (TT: 3 s blocks per channel, RMS·√2, top 20 %, 2nd-highest peak).
  - Limiter hits/s (samples within 0.5 dB of the previous 3 s max).
  - L/R correlation per 100 ms block.
- **Per hop (512)**: Hann FFTs of 512 and 2048 every hop, and 8192 every 4th hop (23 Hz). Each FFT packs L as real and R as imaginary.
  - 256 log rows (20 Hz–20 kHz) built from tiers: 8192 below 250 Hz, 2048 from 250 Hz to 3 kHz, 512 above. Crossfade ±¼ octave at the
    boundaries.
  - Row power = overlap-weighted Σ|X|²·32/(3N²) (full-scale sine = 0 dB, pink = flat). Rows narrower than a bin
    interpolate the bin power.
  - Column out: dB per row plus direction per row (x = (R−L)/(R+L), y = (M−S)/(M+S), as Int8 ×127).
  - A window shows an event when its centre is on it: 104, 19 and 8 ms after it for the three tiers, so a hit is
    drawn slanted. The look setting "bands aligned in time" (off at the start) holds the two shorter tiers back 8
    and 9 columns, in the column only: the hit is upright, about 100 ms after it. Radar, lanes and numbers do not
    wait.
  - Radar: 72 log bands from the same tiers, with the old smoothing (attack 0.05 s, release 30 dB/s).
  - Features: centroid, flatness, rolloff95 (of the smoothed 2048 spectrum); slope = LSQ fit of row dB vs log2 f over 100 Hz–10 kHz (`slope−3` =
    per-Hz dB/oct); cutoff = highest row with long-term level above (mean of 1–8 kHz) − 35 dB, steep if it drops >25 dB
    over ±6 rows.
  - Balance: the 8 old bands from rows (vs pink), each against the median band.
  - Stereo: side share, mono loss, L/R balance, side share below 120 Hz, side share in 4 bands (<120, 120–500, 500–4k, >4k), each the ratio of smoothed powers.
  - Chroma from 8192 (100–5000 Hz, tuning-corrected); tuning (cents, from parabolic peaks 200–2000 Hz, circular EMA);
    bass note (the note of 31–123 Hz whose first 8 harmonics together are strongest).
  - The change of harmony for the bar's beat 1: the chord change (16 chroma frames each side) and the bass note change.
  - Onset function = spectral flux of the 2048 log power (bins up to 11 kHz), 93.75 Hz, 8 s ring.
- **Slow (every 0.5 s of audio)**:
  - Tempo: the old voting/lock on the flux ODF says which whole BPM; within 2 % of it the exact period is the one
    whose comb over the 8 s ring is sharpest (median of 16 readings), and the shown BPM is that, rounded (the lock
    alone sat up to 1 % off: 185 for 186). Beat phase: the last 4 s place it to the frame, 120 s of squared flux
    folded on one beat say where in the period it is (beat or off-beat); the fold starts with the 8 s already heard.
    A beat is reported at the moment of its sound, 2 hops before the end of its frame. Swing (offbeat peak position in the folded ODF, as %), meter (3 when the flux and
    the kick band repeat every 3 and 6 beats 1.3 times better than every 2 and 4, over the last 9 and the last 14
    beats), onsets/s (peak picking) and peak 1 s
    density.
  - Key (Krumhansl, slow chroma) with Camelot code, relative key, r and top 3.
  - Chord (11 templates, ranked with the held bass note) plus the last 4 distinct chords.
  - LRA and DR.
- **Every 100 ms of audio**: a lane sample `{m, lo(<250), mid(250–4k), hi(>4k)}` in dB.
- `reset()` = new track scope (I, LRA, maxima, DR, key, tempo votes, chord history).

## Worker ↔ page messages
- page → worker:
  - `{t:'start', tap}`
  - `{t:'reset'}`
  - `{t:'gain', db}`
  - `{t:'pause', on}`
  - `{t:'heard', on}` (open/close the 2nd stream)
- worker → page:
  - `{t:'cols', n, db:Float32Array, dx:Int8Array, dy:Int8Array}` (transferred, batched at most 60 Hz)
  - `{t:'radar', x, y, lev}`
  - `{t:'odf', v}` (new onset values)
  - `{t:'stats', s}` (10 Hz)
  - `{t:'tempo', votes, …}` (2 Hz)
  - `{t:'lane', …}` (10 Hz)
  - `{t:'ee', h, coh, delayMs}` (2 Hz, Easy Effects curve: dual-FFT H = Gxy/Gxx on 64 log bands, delay found by
    cross-correlation every 5 s)
  - `{t:'status', tap, sink, desc, state}`

## UI (ui/)
- **Lane** (22 px, replaces the bar): the whole track by position. Height = M, colour = lo/mid/hi mix of theme roles. A status line (`#laneS`, red for a capture or device problem, yellow for a note) says in words what is wrong: `no audio: capture stopped, retrying…`, `no audio device`, `player not found: showing all audio`, `picked app not playing: nothing measured`; it is written only when it changes (decision 013). A dim `update vX.Y.Z` link opens the releases page when the server says a newer release exists; the menu item `check for updates: on/off` turns the check off.
  Playhead synced to MPRIS. Dim "ghost" of the last play from `/track`. Text overlays: title · artist | I TP LRA PLR BPM
  key | tap + vol comp.
- **Spectrogram**: a ring of dB columns (survives resize). Palette/gain/tilt re-render the whole history. 1 column = 1 hop.
- **Footers**: live numbers only. All help sits behind `?`.
- **Colour grammar**: ok/caution/over = theme green/yellow/red. Accent = current value only. Red is only for problems.
- **Nerd mode** (`n` cycles: visuals → numbers → numbers + visuals). Two extra tiles appear:
  - TRACK: 6-axis radar (loud, punch, density, width, bright, low) as library percentiles.
  - CHAIN: Easy Effects curve + stream/graph/sink/HUD lines.
- **Keys**:
  - `h`/`l` focus a module; `j`/`k` depth (glance → numbers → expanded); `Esc` returns everything to glance.
  - `c` copies the track card; `,`/`.` visual offset ±5 ms; `a` switches the tap.
  - `p`, `t`, `[`, `]`, `r`, `space` work as before.
  - Arrangement, per layout (saved in `layout.json` as `vertical` and `lines`). The direction is auto by default: top to
    bottom while the module area is taller than it is wide, side by side otherwise, checked again on every resize; `v`
    steps it auto → side by side → top to bottom → auto (`vertical: false | true`, absent = auto). `g` steps the lines
    1 → 2 → 3 → 4 → 1: rows side by side, columns when vertical. The shown modules are dealt into the lines in slot
    order, as evenly as they go (8 in 3 lines: 3 3 2); the lines share the space equally, and a module's width factor
    (`<` `>`) sizes it along its line. The radar stays a square: the cross size of one line, at most half the line's
    length.
- **Hover readouts** on every canvas. Verdict words show their rule.
- **Track scope**:
  - When the trackid changes, POST the previous track to `/log` (if it played ≥30 s), then `reset()`, then fetch `/track`.
  - `r` = reset stats only.

## Tests (npm test)
- Tech 3341 cases 1–5 (M/S/I ±0.1).
- Tech 3342 cases 1–4 (LRA ±1).
- True peak on an fs/4 sine at 45° (±0.3 dB).
- Sine row level and centroid; pink-noise flatness across tier seams; stereo side/correlation.
- Click tracks at 128 and 174 BPM, and a soft 808 at 150 BPM (lock ±1).
- Triad → chord; cadence → key; A440 +20 ¢ → tuning.

## Fit + readability (full nerd mode) — implemented 2026-11-14, rules 1–5; rule 6 skipped (the radar stays full size)
Budget: the tiles get about 1600 × 150 CSS px.
- At a 10 px floor (≈6.1 px per char, 13 px lines) that's ≈260 chars × 11 rows ≈ 2900 chars.
- Numbers mode needs ≈1450, so it fits.
- Full mode gives the text half the height, ≈1450, so there's no slack and fonts fall to 7–8 px. That's what the screenshot shows.

Rules:
1. **Type never yields, content does.** Floor 10 px, headline values 13 px. Every cell gets a priority: 1 headline, 2 detail, 3 deep.
   `fitFace` drops priority 3, then 2, until the floor holds. Dropped cells stay reachable through hover and `j` (wide).
2. **Full mode labels the picture instead of repeating it.** A value the visual already encodes is printed on the visual:
   balance bar dB, tone marker values, BPM in the pulse, key in the circle, width % on the stereo line.
   The text block keeps only what the picture can't show.
3. **Layout by aspect, per tile, at fit time.** Round visuals need height, so they sit side by side with their text:
   harmony circle, rhythm pulse, track hexagon. Wide plots stack: loudness, tone, stereo, balance, chain.
4. **Width follows content area (done), with a minimum set by the visual** (a circle needs about the tile height).
5. **Hide what says nothing.** CHAIN only shows while Easy Effects has an active stack. The server reads this from Easy Effects itself:
   `easyeffects -b 3` (1 = bypassed, 2 = active; run only when EE runs, its config changes, or every 30 s), the loaded preset's
   `plugins_order` (or `ee_soe_*` graph nodes), and per-plugin `bypass=true` in `~/.config/easyeffects/db/*rc` `[soe][Name#n]`.
   States: off · bypassed · empty · all bypassed · active. When CHAIN is hidden, the lane shows the state, quantum and xruns.
6. **In full mode the radar shrinks to ~75 % of the height.** The spectrogram stays at 13 %.

## Modules & layouts (2026-11-14)
- 13 visualizers, each one DOM element moved between `#main` and `#parking`:
  spec · radar · loud · rhythm · neck · tone · bal · stereo · harm · func · scale · track · chain.
- 4 layouts (keys `1`–`4`: mix · theory · groove · everything) live in `~/.config/audio-hud/layout.json`
  as `{cur, layouts: [{name, slots: [{id, w, nerd?}]}]}`, via `GET`/`PUT /layout`. The file is hand-editable.
- Editing:
  - `h`/`l` focus, `H`/`L` move, `s` (or double-click) swap through a picker grid.
  - `+` add, `x` remove, `<`/`>` width ×1.2, `o` nerd-only, `R` reset.
  - Drag one module onto another to reorder it.
  - A visualizer can only be shown once: picking one that is already shown makes the two slots trade.
- Widths = base weight per mode (`GLANCE_W` / `NERD_W` / `FULL_W`) × the slot's factor. The radar is always square.
- Volume compensation applies only when Spotify's stream is playing alone on the tap. Other apps show in the lane
  (`+vesktop`).

## Sources (2026-11-15)
- `/pcm?tap=apps&only=a,b` or `&except=a` starts pw-record with `node.autoconnect=false`.
- A link manager (`pw-dump` + `pw-link`, every 2 s, only while that stream is open) links the chosen apps' output ports
  (FL/FR; MONO → both) into it and removes stale links. That follows streams that come, go or get recreated.
- Output ports fan out, so the apps' own routing is untouched. The links vanish with the capture.
- `f` opens the source picker (enter = listen to, x / shift-click = leave out). The choice is saved as `sources` in
  layout.json. The `chain` event lists every app (`apps`).
- Volume compensation applies only when Spotify is playing, included, and no other included app is playing.

## Theory (dsp/theory/, tested in tests/dsp/theory/)
- **Chords:** 11 templates (triads, 7, maj7, m7, m7♭5, dim, sus2/4, aug, and the power chord `5`: root and fifth).
  Scoring is cosine similarity × a weight, so richer chords pay a little. The bass note ranks the chord rooted on it
  1.15 times higher: it tells Esus2 from Bsus4 and E from C♯m7. A power chord's numeral takes the class of the key's
  chord on its degree. Measured in [docs/TRUTH-SET.md](docs/TRUTH-SET.md).
  No chord and no key is named on noise: the fine spectrum has to hold peaks (its flatness inside half-octave bands
  is 0.87 or more on noise and never above 0.82 on the charted songs; the line is 0.85). Nor on drums alone, as far
  as they can be told: the peaks of notes played in tune are all the same cents off a grid of 12 notes, those of a
  kit are not (how alike they are: 0.03 on drum recordings, 0.29 on songs; the line is 0.04, read from 4 s on). On
  real drums alone a chord then shows in 22 % of the views (81 % without it; a kit with no bass that holds has to
  reach 0.1), and no key is named after 14 s without notes, on songs in 93.4 % of the frames
  (93.5 %); the harmony's say on the bar's beat 1 stops with it.
- **Roman numerals:** relative to the mode (minor: i ii° III iv v VI VII). Function kinds: tonic / subdominant / dominant
  (harmonic-minor V counts as dominant) / secondary (V/x) / borrowed / chromatic.
- **Progressions:** matched in relative-major numerals, so minor songs match the same patterns. Loops match in any
  rotation. 王道進行, 丸サ進行, 小室進行, カノン進行, Axis, 50s, Andalusian, ii–V–I, borrowed iv, IV–V–vi.
- **Mode:** the whole-track pitch-class profile around the key tonic, judged by the degrees that tell modes apart:
  ♯4 Lydian · ♭7 Mixolydian · ♮6 Dorian · ♭2 Phrygian · ♮7 harmonic · ♮6+♮7 melodic.
- **Necklace:** (redesigned 2026-12; the numbers and the lab are in [docs/necklace-handoff.md](docs/necklace-handoff.md))
  - Three drum bands: kick 40-150 Hz, snare crack 150 Hz-5 kHz, hats 5-16 kHz. Flux with both frames floored by the
    current frame's floor (low at the mean bin power, mid and high 20 dB under it). Only picked onsets are folded
    (local max over ±2 frames above a ≈260 ms median plus 0.05), at their own frame.
  - Folded into 16 steps per bar (12 in 3/4) on a phase grid: the exact tempo, the stored pattern moves with the
    beat anchor, a new period keeps the bar phase, 8 s memory. Step 0 is a beat of the tempo.
  - Names come from template correlation at every rotation (`theory_name_groove`): groove (four on the floor +
    backbeat, dembow, breakbeat, rock / pop, half-time, waltz, 6/8), then a layer's kit name, a shape (clave,
    tresillo, habanera, bossa) or Euclidean E(k,n). The same call picks the downbeat, among the beats only (a bar
    starts on a beat of the tempo, so the hand and the beat pulse agree).
  - Beat 1 also listens to the harmony: the chord change and the bass note change are folded onto the bar (20 s), and
    the namer's beat 1 moves by whole beats to the beat they happen on. Drums alone leave the namer's choice: a bass
    note counts as held through at most 2 frames (85 ms) without it, so the gap between a kick and a snare is not a
    bass that changes, and the harmony is silent while under half of the last 10 s held notes (2026-12-12; on 52
    charted songs beat 1 right went from 24 % to 74 %, on real drums alone it is 47.5 %,
    [docs/TRUTH-SET.md](docs/TRUTH-SET.md)). The bass note is shown for 1 s after the last frame that held it.
  - What is shown is voted: each 100 ms answer (groove, downbeat) adds a vote that fades over 1.5 s, and the shown
    answer changes only when another has 1.5 times its votes. The downbeat lives in bins of the ring and moves with it.
    The meter changes only after its guess held 2.5 s for a 3, 3 s for a 4 (a change restarts the ring).
  - On the quick set of labelled loops the groove is right in 55 % of the views (the old necklace 8 %). On two real
    tracks the shown groove changes 3-10 times a minute (before the votes about 32) and 80 % of the lit steps stay lit
    from one second to the next (before about 50 %). Open: the tempo tracker locks dembow at 152.

## Status (2026-11-14; the code moved to the Code Book layout in 2026-12)
- [x] server: taps, Host check, SSE now/chain, sqlite log/track/library
- [x] dsp + tests (`npm test`)
- [x] ui/audio_clock: audio clock, heard stream + Easy Effects transfer curve on demand, silence gate (paused ≈ 0.4 % of a core)
- [x] ui: lane, dB-history spectrogram, colour grammar, live footers, nerd faces, TRACK/CHAIN, hover, h/j/k/l, `?`
- [x] launcher (`?tap=`), README
- [x] live check: headless chromium on port 7788 against the real stream: glance, nerd, help, focus/expand, hover
- [x] round 2: lane text and waveform in separate areas; theme frequency colour code (radar, lane) + sequential theme heatmap;
  TONE = long-term spectrum vs pink with tilt/centroid/rolloff/bandwidth markers; STEREO = side share per band coloured by pan;
  nerd faces = cell grids packed to the best column count, tile widths follow content; peaks reset when the volume comp changes (23/23 tests)

Measured: worker DSP ≈ 0.4 ms per hop ≈ 3.7 % of one core while music plays; page runs at monitor Hz visible / ~0 hidden.
2026-11-17 (240 Hz panel, playing, % of one core): on screen at every vsync (~120 fps reached) GPU process 100, main 50, kwin 16,
worker 13, server 5; with 60/30 fps tiers GPU 46, main 30, kwin 12;
with dirty drawing + those caps GPU 29, main 18, kwin 5 (HUD total ≈ 73 vs 203). Off screen: main 1.3, worker 12, server 4.5.
Open: the 8192 FFT is the main cost (radix-4 would save ~30 %); swing is rough on dense metal; the meter follows a change of bar length after about 5 to 8 s (18 beats).

## Performance backlog (2026-11-17)

Written before the move to folders: `updateText()`, `Engine.hop()` and the tile names are the old code's; the same code now lives in `ui/faces`, `dsp/engine` and `ui/tile_*`. Idle numbers after the move are in [decisions/007](decisions/007-idle-draws-nothing.md).

Constraint: none of these may change what the analysis computes. Measure each one the same way, with Spotify playing and the
HUD on screen, for 10 s: CPU per thread from `/proc/<pid>/task/*/stat` for the HUD renderer (the biggest-RSS
`--type=renderer` with `--user-data-dir=~/.cache/audio-hud`), its `--type=gpu-process`, the server (`server/main.ts`), and `kwin_wayland`.
The worker shows up as `DedicatedWorker` and the main thread as `chromium`. One sample is noisy (the worker moves 8–13 with
the music), so compare drawing numbers, not the worker. Baseline after dirty drawing, on screen, % of one core:
GPU process 28.5 · main 18 · compositor + raster 8 · worker 8–13 · kwin 5 · server 3.6 ≈ 73.
In btop every Chromium is "chromium": check the PID before blaming the HUD.

Leave alone: the BIOS MUX is set to discrete, so the HUD renders on NVIDIA (renderD129) on purpose.

In the order to try:
1. **`--disable-accelerated-2d-canvas` in `audio-hud`** (one flag, measure only). The tiles are small and use many calls
   (`fillText`, `rgba()` fills), and each call goes over IPC to the GPU process. Raster in the page may be cheaper, or it
   may just move the cost to the raster threads. Keep it only if the total drops.
2. **A static layer per tile.** Grid lines, `freqTicks`, the labels ("narrow / wide / very wide / mono", BPM 80…240,
   loudness −14/−28/−42 rules) are redrawn on every dirty draw. Paint them once into an offscreen canvas, rebuilt on
   `layout()` / `applyTheme()` / dpr change, and `drawImage` it first. Expected ~30–50 % of tile cost (GPU + main).
3. **`updateText()` writes only what changed.** It rewrites every face at 10 Hz; keep the last string per element and
   skip equal ones. Expected ~3–5 of main.
4. **Rhythm tile: fewer state changes.** It builds an `rgba()` string and sets `fillStyle` per onset column. Quantise
   alpha to ~8 steps and fill each step in one pass. It was the costliest tile (≈ 40 ms/s at 60 fps).
5. **FFT (`dsp/fft/`).** The 8192 transform takes ~750 µs, nearly 8× the 2048 one, when it should be ~4.6×: it waits on
   memory (twiddles read with stride `k * step`). Per-stage contiguous twiddles, radix-4, or a real-input FFT for the 8192.
   Output must match; the tests check it. Expected worker −4 to −5.
6. **Bigger PCM chunks.** At quantum 256, each stream arrives as ~190 writes a second; the server pipes each one and the
   worker copies each twice (`buf.slice`). Collect ~20 ms in the server before writing; pw-record's `--latency` stays the
   default quantum (rule 1). Expected server + worker −2 to −3.
7. Small: precompute each row's lo/mid/hi band in `Engine.hop()` (it calls `rowFreq` → `exp` per row per hop), and have
   the worker skip posting `radar` while the page says it's off screen.

What's left after that is mostly fixed cost: KWin compositing a 2560-wide strip, and the analysis itself.
