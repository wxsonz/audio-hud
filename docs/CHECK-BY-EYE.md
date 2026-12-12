# Check by eye

The tests cannot see a picture. After the move to the Code Book layout (and after any change to a tile, the page wiring or the schedule) look at these. Each item says how to see it and what "right" looks like. "Old" means the version before the move: run it from a checkout of `main` as it was before the merge (`git worktree add ../audio-hud@old <commit before the merge>`), on its own port (`PORT=7788 ./audio-hud`), side by side with the new one.

## How to run
1. Start Spotify (or any player) and play a song with drums, vocals and a clear key. Something with real stereo width helps for the radar and the width tile.
2. In the new tree: `./audio-hud`. A Chromium app window opens, about 1700x800. Close it to stop everything.
3. Press `n` twice to get nerd mode with numbers and visuals, so every tile is on screen. Press `4` for the "everything" layout. Press `?` for the key list.
4. For each item below, put the old window next to the new one, on the same song, at the same moment of the song.

## 1. Every tile still looks the same
Same song, same position, same size. Differences of a pixel in text are fine; a different shape, colour, scale or missing element is not. On a narrow tile (`<` or a narrow window) the header words and the numbers line drop whole parts from the right, the least important first, with a dim `·` between the parts left; nothing is cut mid-word and there is no `…`.

| Tile (key to see it) | Look at | Right looks like |
|---|---|---|
| Lane (top strip; card 27) | the whole-track waveform, the played part and the unplayed part, the playhead, the dim "ghost" of your last play of this track, the text on top | height = loudness (M), colour = low/mid/high mix of theme colours; the played part is brighter than the unplayed; the playhead moves smoothly with the song; the ghost only shows for a track you have played before (play one twice, 30 s or more each); text reads `title · artist` then `I TP LRA PLR BPM key`, then the tap and volume compensation. Colours, ghost, played/unplayed and playhead have no golden: compare with the old by eye |
| Spectrogram (card 28) | colours, scrolling speed, the frequency chips on the left axis, pause | newest column at the right, smooth scroll with no seams or gaps while playing; same palettes as old (`p` cycles palettes, `t` tilt, `[` `]` gain); with `contrast: even` (the default, in the menu) every palette goes from the background to its top colour with no band that looks flat and no part that gets darker as it gets louder, on a dark and a light theme; flame's loudest parts are white-hot (near black on a light theme), not the theme's text colour; `contrast: as the theme` gives the old colours back; the axis chips (20, 100, 1k, 10k) are in the same places; `space` pauses the picture, `space` again resumes it with no jump (the columns that arrived meanwhile are painted); with "bands aligned in time" on (right-click the spectrogram), a snare hit is one upright stroke; off, its top leads its bottom by about 9 columns |
| Stereo radar (card 29) | the square, the arcs, the trail | still a square, and the same size as in old (it is sized from its canvas height now, not from the main area: resize the window narrow and tall, and wide and short, and compare); mono music is a thin line straight up, wide music spreads left and right; the trail fades over about a second |
| Loudness `loud` | the 20 s history of M, S and peak; the I line; the LRA band | same curves and rules (-14, -28, -42); numbers under it match old within the normal jitter |
| Rhythm `rhythm` | onset function, beat grid, tempo votes, the pulse | the beat grid sits on the beats you hear and runs smoothly; BPM in the pulse (nerd full) is the same as old |
| Rhythm necklace `neck` | circle with low/mid/high layers, the bar playhead | the playhead goes round once per bar; the groove name appears when it is sure and stays while the same beat plays; on a real track with a clear beat the kick, snare and hat layers (inner to outer) light their own steps and step 0 (top) is beat 1; each lit dot pops (swells, glows, throws a fading ring) just as the hand reaches it, in time with the hit, and the pop never smears into a trail at 60 fps |
| Tone `tone` | long-term spectrum against pink, tilt/centroid/rolloff/bandwidth markers | same shape; the markers glide, they do not jump; with `smoothing: fast` (right-click) the curve and the balance bars follow a breakdown within about 2 s; with `smoothing: off` they jump with every update (10 a second) and hold nothing of what came before; the choice is still there after a reload |
| Balance `bal` | 8 bands against pink, dB printed on the bars in full mode | same bars and labels |
| Stereo width `stereo` | side share per band coloured by pan, the mono-bass zone | same four bands and colours; words "narrow / wide / very wide / mono" in the same places |
| Harmony `harm` | circle of fifths with chroma and key, the live chord | key shown in the circle; the chord highlights follow the song |
| Chord functions `func` | roman numerals coloured by job, the named loops | numerals appear as chords commit; the colour of tonic / subdominant / dominant matches old |
| Scale and mode `scale` | 12 degrees above the tonic, mode outlined | same mode word as old for the same song |
| Track radar `track` (nerd only) | six-axis hexagon of percentiles against your play log | same shape as old; with an empty play log it shows the empty state, not an error; the header says `library N tracks on track`, and after `a` (the heard tap) the shape is redrawn against the plays logged on heard (`no plays on heard yet` the first time) |
| Chain `chain` (nerd only, Easy Effects) | the transfer curve, coherence, the stream/graph/sink/HUD lines | only appears when Easy Effects has an active stack; the curve moves like old; with no Easy Effects the lane shows the state, quantum and xruns instead; the header reads `<preset> heard +x LU` |

## 2. Hover readouts (cards 36 and 38)
Move the pointer slowly over every tile, the lane, the spectrogram, the radar and the chain curve. Each shows a tooltip near the pointer with a value and what it means (verdict words show their rule). Right: the same text as old for the same spot, the tooltip stays inside the window at the edges, and it disappears when the pointer leaves.

Changed on purpose (review pass, 2026-12-02): with music playing, the tips the controls show (the layout name after `1`-`4`, a picker's description) now stay up for their time. In old, the 10 Hz stats refresh replaced or hid them within 100 ms.

## 3. Idle draws nothing (decision 007)
These are new behaviour the human approved. Measured numbers are in `decisions/007-idle-draws-nothing.md`; this is what you should see.
1. Pause the song. Within about 2 s the picture is frozen and stays frozen: no number flickers, the playhead stops. In `btop`, the HUD's Chromium renderer and GPU process drop to about 0 % (in old they stayed busy at 4 fps).
2. The spectrogram keeps its last picture on silence. Old scrolled it to blank over about 18 s. Press play: the picture continues where it stopped, with no blank gap.
3. Move the pointer over the window while paused: it redraws once, then settles again.
4. Change your terminal theme (ghostty colours): the HUD colours follow within a moment. This is now a file watcher and not a 2 s poll.

## 4. The five situations of PLAN.md rule 3
| Situation | How | Right |
|---|---|---|
| Visible, playing | window on screen, song playing | smooth drawing, no stutter; on a 240 Hz panel the GPU process stays well under old's 29 % |
| Hidden | cover the window with another maximised one (or minimise it) | the HUD draws at most once a second; `btop` shows about 0 for the renderer; uncover it and it catches up at once |
| Other desktop (KWin) | switch to another virtual desktop | it draws nothing; switch back and it redraws, the spectrogram history is still there |
| Simple Grid open | open the Simple Grid effect (overview grid) | it draws nothing while the grid is up; closing the grid brings the picture back |
| Idle | pause, wait 5 s | see section 3 |

## 5. Keys and layout
- `n` cycles visuals, numbers, numbers + visuals. `h` `l` move focus, `j` `k` change depth. `Esc` returns to glance. `1`-`4` switch layouts (mix, theory, groove, everything). `s` swaps the focused tile (or double-click), `H` `L` move it, `+` adds, `x` removes, `<` `>` change width, `o` nerd-only, `R` resets. Right: each key does what the help (`?`) says, and your edits are still there after you close and start again (`~/.config/audio-hud/layout.json`).
- `a` toggles the tap (pre-EE and post-EE); `f` opens the source picker; `,` `.` move the beat offset by 5 ms; `r` resets the stats; `c` copies the track card (paste it somewhere: `Title - Artist | I ... LUFS | TP ... | LRA ...`).
- Right-click a tile: the menu lists the same actions with their keys.
- Arranging with the pointer (decision 012). Hover a module: a grab hand in its middle; near an edge that is not the window's border, a resize cursor and an orange bar on that edge. Drag a module's middle: it lifts and follows the pointer and keeps drawing (the spectrogram scrolls while carried); a faint 24 x 24 grid and a dashed cell show where it would land; the others glide out of the way. Over another module's middle they trade places; near its side it takes that half (drop it on the bottom of the spectrogram: it goes under it). The label at the top says what will happen; let go and it glides in. `Esc` while dragging puts everything back. Drag an edge: it moves in grid steps, the label says `<name> · w × h of 24`, the modules beyond give way (pushed along when the next one is already small). Right: nothing flickers, no module is cut to nothing, each canvas is sharp after it lands, and after a restart the arrangement is still there; `g` deals it back into lines, `R` resets it, `v` turns it top to bottom (the same board, transposed). Every layout key (`H L x < > o v g R`) shows a short label and the grid for a moment, and the modules glide.
- Arrangement (`v`, `g`). Make the window narrow and tall (about 450 x 1300) without pressing anything: the modules stack top to bottom by themselves (auto); make it wide again and they go back side by side. `v` steps auto → side by side → top to bottom → auto (the right-click menu shows `stack: auto (top to bottom)` and so on). Narrow and tall, stacked top to bottom: each as wide as the window; the radar is a centred square no taller than half the window; `<` `>` now change a module's height; the right-click menu says move up / down, taller / shorter. Press `g` (side by side, wide window): the modules split into 2 rows, then 3, then 4, then back to 1, dealt in slot order and evenly (8 modules in 3 rows: 3 3 2); the radar shrinks to the height of a row. Top to bottom, `g` makes columns instead. Right: no tile is cut to nothing, the faces (`n`) still fit, the lines are split by a thin border, and after a restart each of the four layouts keeps its own direction and lines. Open `?` in the narrow window: one column of help.
- Switching track: the lane and stats restart for the new track, and the previous one (if played 30 s or more) is logged: the ghost shows next time you play it.

## 6. Where it runs
- `./audio-hud serve`: only the server, no window. Open `http://127.0.0.1:7787/` in any browser. The Spotify pane (`?embed=1`, spicetify theme) still gets its colours from `/theme`.
- Linux, missing parts: on a machine without one of them (or with `AUDIO_HUD_BROWSER=/nope ./audio-hud` for the browser), `./audio-hud` prints `missing: ...` lines with an install command for the distro (`sudo pacman -S ...` and so on), names the browser if none is found, and exits 1 with no window. `./audio-hud check` shows the same list and exits 0 when all is there.
- Linux, second start: with the window open, run `./audio-hud` again. The message says the server is already running; there is still one node process on the port (`ss -ltnp | grep 7787`), no second window appears or the existing one comes forward, and the second command returns to the prompt without stopping the first server. Closing the window stops the server.
- Linux, port taken: run something else on 7787 (`python3 -m http.server 7787`), then `./audio-hud`. It starts on 7788 and the window shows the HUD (not the other program).
- Linux, `dev`: `./audio-hud dev` restarts the server when a file under `server/` is saved (the page reconnects); a plain `./audio-hud` does not.
- Linux, desktop entry: after `./install.sh`, the app menu has audio-hud with a second action "audio-hud (what you hear)". After `./install.sh --autostart` and signing out and in, the window opens by itself. `./install.sh --uninstall` removes both entries.
- Windows: double-clicking `install.cmd` in a fresh extracted ZIP ends with the HUD open and the two shortcuts made; the shortcut then opens the Edge window and the lane is the title bar: drag, maximise and the three buttons work. Not tested here.
- Windows, install question: after the shortcuts the console asks `Start audio-hud when you sign in? [y/N]`. Answer `y`: an audio-hud shortcut appears in the Startup folder (`shell:startup`) and the HUD opens at the next sign-in. Answer `n` (or run `win\uninstall.cmd`): no such shortcut is left.
- Windows, tray: a speaker icon with the tooltip "audio-hud" sits in the notification area while the window is open. Right-click, "Quit audio-hud": the Edge window closes, the node process is gone from Task Manager, and the icon disappears. Closing the window by hand also stops the server (the icon goes at once).
- Windows, second start: double-click the shortcut again while the window is open. No second server starts (one node process in Task Manager); the existing window comes forward.

## What changed on purpose (so it is not a bug)
- Idle draws nothing and the spectrogram holds on silence (decision 007).
- `POST /` is 404: only `GET /` serves the page. Nothing in the repo or the Spotify theme posts there.
- The old `/hud.js`, `/dsp.js`, `/worker.js` routes are gone; the page loads its modules from `/ui/`, `/dsp/`, `/shared/`, `/lib/`.
- `theme.json` is `data/theme.json`.

## After the rhythm and harmony changes of 2026-12-11
The numbers are in [TRUTH-SET.md](TRUTH-SET.md); these are what only eyes and ears can say.

| Tile | Look at | Right looks like |
|---|---|---|
| Rhythm `rhythm` | the beat grid against what you hear, on a fast rock song | the flash is on the beat, not between beats, and stays there through a break; it is about 20 ms earlier than before, so a visual offset (`,` `.`) tuned by eye on the old beat may now be 20 ms too early |
| Rhythm necklace `neck` | the bar playhead on a song with clear chord changes | the playhead is at the top when the chord changes; a 4/4 song shows 16 steps and does not fall to 12 |
| Harmony `harm` | the chord name on distorted guitars | `E5`, `A5` where the guitars play root and fifth (before: a major chord); the two notes are outlined, not three |
| Tone `tone` | the bass note under a busy mix | the note the bass plays, not the one a fifth above it |
| Rhythm `rhythm` | the BPM on a song whose tempo you know | the song's own number (186, not 185); the beat grid does not creep against the music over a minute |
| Rhythm `rhythm` | the flash through a verse where the off-beat is louder | it stays on the beat: no jump to the off-beat and back |
| Rhythm necklace `neck` | the bar playhead against the beat flash | the playhead passes a quarter mark exactly when the beat flashes; it never runs half a beat apart from it |
| Rhythm necklace `neck` | a beat with a hat on every eighth | the high layer lights most of the eighths (6 of 8 or so), not only the accented ones |
| Rhythm necklace `neck` | a song that goes into bars of 3 for a passage | the ring goes to 12 steps about 5 s into the passage and back to 16 about 5 s after it |
| Loudness `loud` | `crest` on a track with one channel much louder | the same as that channel alone would read (before: up to 3 dB more) |
| Harmony `harm` | rain, applause or static, and the gap between two tracks | no chord and no key; a song's chord is back within a second or two of its first notes |
| Harmony `harm` | a track of drums alone (a drum solo, a count-in of some bars) | the chord goes after about 4 s on most kits (a kit that rings near a note keeps one); with the band back it returns within a second or two |
| Tone `tone` | the tilt in the first seconds of a track | it reads the track's tilt from the first second, not too bright for 10 s |

## After the legibility pass of 2026-12-12
No number changed; what changed is where things are written and how the modules are dealt. Look at each layout (`1` to `4`) at the strip's usual size, then make the window narrower. Then look at the full view: `n` twice (numbers and visuals), `4`, a window about 1170 x 1250, `g` twice for three columns.

| Where | What to look at | What "right" looks like |
|---|---|---|
| Every tile | the header words and the numbers line on a narrow tile | whole parts, the most important first; a part that does not fit is gone, not cut in a word (only a first part too long for the tile alone ends in "…") |
| Layout, `4` (everything) | 13 modules in a strip about 1920 x 420 | two lines, every module whole (before: one line, the last cut off); a strip under about 360 px high keeps one line; `g` still sets more lines |
| Radar | a line with many modules | the radar is smaller before the others are squeezed under their least width |
| Loudness `loud` | the curve and the legend | the scale ends at -28 for normal music (the curve uses the tile's height) and at -42 when a quiet passage is on screen; the legend has a row to itself above the plot |
| Rhythm `rhythm` | a tile higher than wide | the BPM pulse in a row of its own at the top, the onset plot the full width under it |
| Rhythm necklace `neck` | the groove name | in the header; under the ring only when the header has no room and the tile does; never across the ring |
| Stereo `stereo` | "narrow", "wide", "very wide", "mono" | each on a small dark plate over the bars, readable |
| Tone `tone` | "centroid", "95%", "bw" (and their values in nerd mode) | one row each, no line through a label, none past the edge; in the balance tile a value sits at the end of its bar |
| Harmony `harm` | the note names of the wheel | every one readable: light on the dim wedges, dark on the lit ones |
| Chords `func` | the strip and the line under it | a numeral only where it fits its block; the line under the strip is the chords heard, the progression's name is in the header only |
| Track radar `track` | LOUD and WIDE on a high tile | inside the tile, not cut by its edge |
| Lane (top strip) | the numbers after the title and the text at the right, in a narrow window | whole parts only, the last ones gone first: never a number cut in its digits ("PLR 9.…") |
| Rhythm necklace `neck`, full view | the picture beside its cells | no groove name on the picture: the header and the cells have it |
| Scale `scale`, full view | the top left of the bars | no mode name on the first bar: the header has it |
| Tone `tone` | "tilt … dB/oct" at the bottom left | readable, the spectrum's line does not run through it |
| Balance `bal`, full view, with a play log | a value next to the white tick of your library's median | the value is clear of the tick (before: the tick struck through it); a down bar's value is under its bar |

## After the radar's left–right map of 2026-12-12
Play a song you know well with a mono bass and wide cymbals or pads. Right-click the radar. Look at a strip (side by side, about 1700 x 300) and a column layout (`v` until top to bottom, or a window higher than wide).

| Where | What to look at | What "right" looks like |
|---|---|---|
| Radar's menu | the module column of the radar | one item `left–right map`, ○ at first, ● after a click; no such item on another module |
| Radar, column layout | the map on | the module is half as long again: the rings on top, the map under them, the same width |
| Radar, strip | the map on | the rings at the left, the map beside them; the others of the line keep their width when the line is crowded (the radar is smaller first) |
| Radar map | the bass and the highs | the bass is a thin stack of short dashes on the middle line; wide highs (cymbals, reverb) are wide, fainter dashes; a panned instrument sits off the middle on its side |
| Radar map | a band out of phase (a phase-flipped test track, or a wide synth) | its dash is dotted |
| Radar map | the trail | the dashes fade in about half a second, slower than the rings |
| Radar map | hover over a row | the hover line names that band (Hz, side, phase, dB), as on an arc; over a silent row or the margin, what the map is |
| Radar map | the labels | `L`, `left · right by pitch`, `R` over the plot; 100, 1k, 10k at the left on their rules |
| Radar, map off | the radar | exactly as before: a square, the same rings and labels |
