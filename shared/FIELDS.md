# FIELDS: shared fields (FLOW-9)

One row per field that more than one folder reads. Change a row in the same change as the field.
Writer = the only folder that sets it (FLOW-1). `eng` = dsp/engine, `clock` = ui/audio_clock, `feed` = ui/feed.
Readers: `tiles` = the `ui/tile_*` folders, `playlog` = ui/playlog, `lane` = ui/lane, `ctrl` = ui/controls.
Invariants are at the end.

## Constants and tables (shared/audio_constants.ts, tables.ts)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `RATE` | number | Hz | shared | all | capture sample rate, 48000 |
| `HOP` | number | frames | shared | eng, ui | frames per analysis hop = one spectrogram column |
| `BLOCK` | number | frames | shared | eng | one loudness block, 100 ms |
| `ROWS` | number | rows | shared | eng, ui | log-frequency rows per column, row 0 = 20 Hz |
| `FMIN`, `FMAX` | number | Hz | shared | eng, ui | lowest and highest row edge (20, 20000) |
| `LOG_SPAN` | number | ln | shared | eng, ui | `ln(FMAX / FMIN)` |
| `RADAR_BANDS` | number | bands | shared | eng, ui | log bands of the radar (72) |
| `RADAR_FLOOR` | number | dB | shared | eng, ui | a radar band below this is silent (-66) |
| `RADAR_MAP_SHARE` | number | share | shared | ui layout, radar | with its left–right map the radar module is this much longer than its square (0.5): ui/layout sizes the box, ui/radar cuts it |
| `NECK_SUB` | number | bins | shared | eng | necklace bins per step (4) |
| `ORATE` | number | Hz | shared | eng, ui | onset-function rate, `RATE / HOP` = 93.75 |
| `OLEN` | number | values | shared | eng | 8 s of onset function |
| `BPM_MIN`, `BPM_MAX`, `NB` | number | BPM, count | shared | eng, ui | tempo range 60..260 and its 201 values |
| `XF_BANDS` | number | bands | shared | transfer, ui | bands of the Easy Effects curve (64) |
| `NOTES` | string[12] | - | shared | theory, ui | pitch-class names from C |
| `BAL` | rows | Hz | shared | eng, ui | tonal balance bands: name, lo, hi, word when hot, word when cold |
| `WIDTH_BANDS` | rows | Hz | shared | eng | stereo width bands: name, lo, hi |
| `PRIOR` | Float64Array[NB] | weight | shared | eng, ui | tempo prior, 1 at best |

## Engine output, `t_stats` (written by `eng`, sent by `clock` as `stats`, read by feed then tiles, playlog, lane, ctrl)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `t` | number | s | eng | tiles | audio time since the engine started |
| `heard` | boolean | - | eng | tiles, playlog | sound above -70 dB was seen since the last reset |
| `level` | number | dB | eng | feed, tiles | level of the latest 2048 spectrum; -120 in silence |
| `gain` | number | dB | eng | tiles | volume compensation in force |
| `M`, `S`, `I` | number | LUFS | eng | tiles, playlog | momentary (400 ms), short-term (3 s), integrated (gated) loudness over the track, at most its last hour; -Infinity = none yet |
| `LRA`, `lraLo`, `lraHi` | number | LU, LUFS | eng | tiles, playlog | loudness range (Tech 3342) and its 10th/95th percentile edges, over at most the last hour; NaN until 20 short-term values |
| `Mmax`, `Smax` | number | LUFS | eng | tiles | highest M and S since reset |
| `TP`, `TPmax` | number | dBTP | eng | tiles, playlog | true peak, last 400 ms and since reset |
| `SPK`, `SPKmax` | number | dBFS | eng | tiles, playlog | sample peak, last 400 ms and since reset |
| `PLR` | number | dB | eng | tiles, playlog | `TPmax - I` |
| `PSR` | number | dB | eng | tiles, playlog | peak-to-short-term, last 3 s |
| `DR` | number | dB | eng | tiles, playlog | dynamic range (TT meter) over at most the last hour, NaN until 2 blocks |
| `crest` | number | dB | eng | tiles, playlog | peak over RMS, last 3 s: the largest sample of either channel over the RMS of the louder channel |
| `overs`, `clips` | number | samples | eng | tiles | samples over 1.0, and at or above 0.9999, since reset |
| `hits` | number | per s | eng | tiles | limiter hits: samples within 0.5 dB of the 3 s peak |
| `side` | number | 0..1 | eng | tiles, playlog | side share of energy (S / (M + S)) |
| `corr` | number | -1..1 | eng | tiles, playlog | L/R correlation, smoothed per 100 ms |
| `monoLoss` | number | dB | eng | tiles | level lost when summed to mono |
| `lr` | number | dB | eng | tiles | R minus L level |
| `lowSide` | number | 0..1 | eng | tiles, playlog | side share below 120 Hz |
| `widthBands` | number[4] | 0..1 | eng | tiles | side share of the energy of each `WIDTH_BANDS` band (1 s) |
| `centroid` | number | Hz | eng | tiles, playlog | spectral centroid of the smoothed 2048 spectrum |
| `rolloff` | number | Hz | eng | tiles | frequency below which 95 % of energy lies |
| `flatness` | number | 0..1 | eng | tiles, playlog | spectral flatness, 100 Hz - 16 kHz |
| `slope` | number | dB/oct | eng | tiles, playlog | long-term tilt; pink = -3 |
| `cutoff` | number | Hz | eng | tiles, playlog | highest row within 35 dB of the 1-8 kHz mean; NaN until measured |
| `steep` | boolean | - | eng | tiles | the cutoff is a brick wall (>25 dB drop over 12 rows) |
| `bal` | number[8] | dB | eng | tiles, playlog | deviation of each `BAL` band from the median band (0 = pink) |
| `bpm` | number | BPM | eng | tiles, playlog, ctrl | locked tempo: the exact tempo near the lock, rounded to a whole BPM; NaN = not locked |
| `bpmRaw`, `bpmConf` | number | BPM, 0..1 | eng | tiles | best raw tempo this half second and its confidence |
| `challenger`, `challengeN` | number | BPM, updates | eng | tiles | tempo trying to take over and how many updates it has won |
| `stability` | number | BPM | eng | tiles | std-dev of recent raw tempos |
| `swing` | number | % | eng | tiles, playlog | off-beat position, 50 = straight; NaN = unknown |
| `meter` | number | beats/bar | eng | tiles | 3 or 4: 3 when the onsets and the kick band repeat every 3 and 6 beats 1.3 times better than every 2 and 4, over the last 9 and the last 14 beats |
| `onsetRate` | number | per s | eng | tiles, playlog | onsets per second, last 4 s |
| `onsetPeak` | number | per s | eng | tiles, playlog | highest onset density in one second |
| `chroma` | number[12] | 0..1 | eng | tiles | fast pitch-class profile, C first |
| `chord`, `chordScore`, `chordTones`, `chordRoot`, `chordQ` | string, 0..1, pc[], pc, quality | - | eng | tiles | best chord now ("" where the sound is noise or drums alone: nothing stands out as a note, or the peaks share no grid of 12 notes); shown when score > 0.6. Quality `5` is the power chord (root and fifth, no third); the bass note ranks chords, it does not change the score |
| `chords` | string[<=4] | - | eng | tiles | the last distinct held chords |
| `key`, `keyScore`, `keyRoot`, `keyMinor` | string, 0..1, pc, bool | - | eng | tiles, playlog | estimated key ("" until found, and after 14 s with hardly a note; it does not listen to noise) and its correlation |
| `camelot`, `relKey` | string | - | eng | tiles, playlog | Camelot code and relative key |
| `keyTop` | [string, number][] | r | eng | tiles | best three keys with scores |
| `tune`, `a4` | number | cents, Hz | eng | tiles, playlog | tuning offset and the A4 it implies |
| `bass`, `bassHz` | string, number | note, Hz | eng | tiles | the note of 31-123 Hz whose harmonics together are strongest (a higher bass reads an octave down), and its frequency from its strongest harmonic; "" and NaN once no frame has held a bass note for 1 s |
| `roman`, `func`, `kind` | string | - | eng | tiles | current chord as a roman numeral, its function and kind |
| `timeline` | `t_chord_step[]` | s | eng | tiles | last 8 held chords with roman numerals and hold time `dur` |
| `prog` | `t_prog` + `romans` or null | - | eng | tiles | matched named progression or unnamed loop |
| `mode` | `t_mode` or null | - | eng | tiles | detected mode and its colour note |
| `prof` | number[12] | share | eng | tiles | pitch-class profile of the whole track, sums to 1 |
| `neck` | `t_neck` or null | - | eng | tiles | rhythm necklace; null until the tempo is locked |
| `t_neck` `steps`, `bands` | number, number[3][steps] | steps, 0..1 | eng | tiles | 16 steps per 4/4 bar (12 in 3/4), and the low, mid, high layer (40-150 Hz, 150-5000 Hz, 5-16 kHz) scaled to 0..1, step 0 = the downbeat |
| `t_neck` `active` | number[3][] | step | eng | tiles | the lit steps of each layer: 0..1 energy above 0.55 and 0.15 above the layer mean (low, mid); above 0.4 for the high layer, whose hats between the accents are quieter |
| `t_neck` `names`, `groove` | string[3], string | - | eng | tiles | each layer's own pattern (a kit name, a shape or E(k,n), or empty) and the groove the layers form, from `theory_name_groove`; empty when nothing is sure. There is no `euclid` field any more: Euclid names are in `names` |

## Other engine outputs

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `t_lane` `m`,`s`,`p` | number | LUFS, LUFS, dBTP | eng | lane, tiles | momentary, short-term loudness and true peak of one 100 ms block |
| `t_lane` `lo`,`mid`,`hi` | number | dB | eng | lane | power below 250 Hz, 250-4k, above 4k in that block |
| `t_cols` `n`, `first_hop` | number | columns, hops | eng | spectrogram | columns in the batch; engine hop of the first. A jump in `first_hop` = silent hops were skipped |
| `t_cols` `db` | Float32Array[n*ROWS] | dB | eng | spectrogram | row power, full-scale sine = 0 dB, pink = flat |
| `t_cols` `dx`,`dy` | Int8Array[n*ROWS] | x127 | eng | spectrogram | direction per row: (R-L)/(R+L) and (M-S)/(M+S) |
| `t_radar` `x`,`y` | Float32Array[RADAR_BANDS] | -1..1 | eng | radar, tiles | band direction: balance and phase |
| `t_radar` `lev` | Float32Array[RADAR_BANDS] | dB | eng | radar, tiles | band level, decays 30 dB/s |
| `t_tempo_view` `votes` | Float32Array[NB] | 0..1 | eng | tiles | tempo votes times the prior, scaled to 1 |
| `t_tempo_view` `locked`,`raw`,`conf` | number | BPM | eng | tiles | as `bpm`, `bpmRaw`, `bpmConf` |
| `t_tempo_view` `period`,`sinceBeat` | number | s | eng | tiles | beat period (60 over the exact tempo, not over the whole BPM) and seconds since the last aligned beat, counted from the moment of its sound (2 hops before the end of the frame that saw it); NaN = none |
| `t_neck` `sinceBar`,`barS` | number | s | eng | tiles | seconds since the bar started (from the moment of its sound, like `sinceBeat`), bar length |
| odf values | number | flux | eng | tiles | onset function, 93.75 per second |

## Worker messages (shared/worker_messages.ts)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `cols`, `radar`, `odf`, `stats`, `lane`, `tempo`, `ee`, `status` | `t_from_worker` | - | clock | feed | one message per tag; `cols` and `radar` at most 60 Hz, `stats` and `lane` 10 Hz, `tempo` and `ee` 2 Hz |
| `stats.lt` | Float32Array[ROWS] | dB | clock | feed | long-term spectrum, pink-flat |
| `stats.x.load`, `dspMs` | number | fraction, ms | clock | tiles | engine cost |
| `ee.h`, `ee.coh` | Float32Array[XF_BANDS] | dB, 0..1 | clock | tiles | Easy Effects gain and coherence per band |
| `ee.delayMs` | number | ms | clock | tiles | alignment between the two streams |
| `start.q` | string | - | feed | clock | the `/pcm` query to open |
| `gain.db` | number | dB | ctrl via nowplaying | clock | volume compensation |
| `smooth.name` | string | - | ctrl, main (at start) | clock | a name of `TONE_SMOOTH` (`fast` `off`): the time constants of the long-term spectrum, the balance bands and centroid / rolloff / flatness (off: none, the latest hop as it is); the page saves it as `smooth` |
| `align.on` | boolean | - | ctrl, main (at start) | clock | the spectrogram's bands aligned in time (`engine_set_align`): mids and highs held back about 90 ms so a hit is one upright stroke about 100 ms after it; only the columns change; off by default; the page saves it as `align` (`on` / `off`) |
| idle | - | - | clock | feed | while the engine is silent and nothing differs from the last post, the worker sends nothing (decision 007) |

## Server events (shared/sse_events.ts)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `now.player` | string | - | mpris / win | nowplaying, playlog | the player read: `spotify`, or the short bus name of another MPRIS player (`firefox`, `vlc`, ...); absent when stopped |
| `now.status` | string | - | mpris / win | nowplaying | Playing, Paused or Stopped |
| `now.trackid` | string | - | mpris / win | nowplaying, playlog | player's id of the track; a change = a new track scope |
| `now.length`, `now.position` | number | s | mpris / win | nowplaying, lane | track length and position at `at` |
| `now.at` | number | ms epoch | mpris / win | nowplaying | when the server read `position` |
| `now.title`, `artist`, `album`, `art` | string | - | mpris / win | lane, playlog | what to show |
| `chain.stream` | `t_chain_stream` or null | - | chain / win | nowplaying, tiles | Spotify's sink input |
| `chain.stream.volumeDb` | number or null | dB | chain | nowplaying | its volume; the page adds `-volumeDb` back when Spotify plays alone |
| `chain.stream.others` | string[] | - | chain | nowplaying | other apps mixed into the same sink |
| `chain.apps` | `t_chain_app[]` | - | chain / win | nowplaying, controls | every playing or paused app stream, minus our own |
| `chain.graph` | `t_chain_graph` or null | frames, Hz | chain | tiles | quantum now, default quantum, rates |
| `chain.sink` | `t_chain_sink` | ms | chain | tiles | default sink, latency, xruns |
| `chain.ee` | `t_chain_ee` | - | chain | nowplaying, tiles | Easy Effects state; `active` shows the CHAIN tile |
| `update` | `t_update_info` | - | update | ui/update, lane | a release newer than this build: `version` (no v) and the releases page `url`; sent only when newer, at most once per 24 h, only while a page is connected |
| `vis.on` | boolean | - | kwin | schedule | the window is on screen; false = draw nothing |
| `theme` | `{}` | - | theme | theme (ui) | colour files changed: fetch `/theme` |
| `look` | `t_look_event` | - | look (server) | ui look | every place's look settings, `{ <place>: t_look_file }`; a page reads its own place. `t_look_file` is a string per key of `LOOK_KEYS` (`palette.ghostty` `palette.app` `palette.even` `tilt` `gain` `smooth` `align`, spelled and valued as the page's store has them); sent when a look file exists and after each `PUT /look` |
| `boot` | `t_boot` | - | main (server) | ui update | `{id}`, new at every start of the server; a page that sees a different id from its first reloads (decision 015) |

## HTTP (shared/http_routes.ts)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `ROUTES` | `t_route[]` | - | shared | server/main, tests | every route, method, owner folder |
| `/pcm` query `tap` | string | - | ui nowplaying | capture | `track`, `heard`, a sink name, or `apps` |
| `/pcm` query `only`, `except` | string | app names, comma list | ui nowplaying | capture | which apps `tap=apps` links |
| `/pcm` headers | `t_pcm_headers` | - | capture | clock | which tap and sink answered |
| `/theme` | `t_theme_reply` | - | theme | ui theme | scheme + app colours |
| `/icon.svg` | image/svg+xml | - | assets | page (favicon) | data/icon.svg, unchanged |
| `POST /update` body | `t_update_setting` | - | ui update | update | `{check: boolean}`: the page's setting; false stops the GitHub check |
| `/layout` | `t_layout_file` | - | layout (disk), ui layout (content) | ui layout | the saved layouts |
| `PUT /look?place=` body | `t_look_file` | - | ui look, ui main (new place) | server look | the page's look keys; merged over the place's file (`look.json` for main, `look.<place>.json` else), unknown keys and values over `LOOK_VALUE_MAX` dropped |
| `?place=` | string | - | launcher, ui main | server layout, server look, ui look | a place: `PLACE_PATTERN` (lowercase letters, digits, dashes, at most 32); absent is `main` |
| `?only=` | string | - | whoever opens the page (tui-hud's Spotify pane) | ui nowplaying (through ui main) | the window's own sources: app names, comma separated (lower-cased; each `[a-z0-9][a-z0-9 ._-]*`, at most 64 long, at most 8); the capture is only those apps and no picker or layout file changes it; absent: the place's sources |
| `/log`, `/track`, `/library` | `t_play_record`, `t_track_reply`, `t_library_reply` | - | tracklog | ui playlog | see below |

## Layout file (shared/layout_json.ts)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `cur` | number | index | ui layout | ui layout | active layout, 0..3 |
| `layouts[i].name` | string | - | ui layout, the user | ui layout | layout name |
| `layouts[i].vertical` | boolean | - | ui layout, the user | ui layout, controls | true: modules stack top to bottom; false: side by side; absent: auto, top to bottom while `#main` is taller than wide |
| `layouts[i].lines` | integer | count | ui layout, the user | ui layout, controls | rows (side by side) or columns (vertical) the shown modules are dealt into, in slot order, as evenly as they go; 2..4, absent = 1 |
| `layouts[i].slots[j].id` | string | - | ui layout | ui layout, schedule | visualizer id; each id once per layout |
| `layouts[i].slots[j].w` | number | factor | ui layout | ui layout | size factor 0.3..4: the width side by side, the height when vertical |
| `layouts[i].slots[j].nerd` | boolean | - | ui layout | ui layout | slot only shown in nerd mode |
| `layouts[i].slots[j].cell` | `{x, y, w, h}` | grid units | ui layout (arrange) | ui layout | the slot's place on the 24 x 24 board of a hand-arranged layout, side-by-side frame (shown transposed when vertical); kept only when every slot has one and they tile the board, else the layout is dealt into lines (decision 012) |
| `sources.mode`, `sources.apps` | string, string[] | - | ui nowplaying | ui nowplaying | which apps are captured |

## Play log (shared/track_log.ts)

One file per play: `<data>/audio-hud/plays/<played_at>-<trackid>.json` = `t_play_record` (writer `tracklog`, atomic). `<data>/audio-hud/index.sqlite` is derived and rebuildable.

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `summary.trackid` | string | - | ui playlog | tracklog | the player's track id; required |
| `summary.played_at` | number | ms epoch | ui playlog | tracklog | start of the play; also the file name and the sort key |
| `summary.listened` | number | s | ui playlog | tracklog | seconds of sound while Playing; a play is logged at 30 or more |
| `summary.I`, `LRA`, `TP`, `SPK`, `Mmax`, `Smax`, `PLR`, `DR` | number | LUFS, LU, dBTP, dBFS, LUFS, LUFS, dB, dB | ui playlog | tracklog | end-of-track values of the stats of the same name (`TP` = `TPmax`) |
| `summary.PSR`, `crest`, `onsetRate`, `centroid`, `flatness`, `slope`, `side`, `corr`, `lowSide`, `low` | number | as stats | ui playlog | tracklog | mean over the sound the track made |
| `summary.bal0..bal7` | number | dB | ui playlog | tracklog | mean `bal` per band; `low` = mean of bands 0 and 1 |
| `summary.bpm`, `bpmConf`, `swing`, `onsetPeak`, `key`, `camelot`, `keyR`, `tune`, `cutoff` | number or string | as stats | ui playlog | tracklog | end-of-track values |
| `summary.tap`, `volComp` | string, dB | - | ui playlog | tracklog | tap measured and compensation applied |
| `lane.res` | number | s | ui lane | tracklog | seconds per entry (0.5) |
| `lane.m`, `lo`, `mid`, `hi` | (number or null)[] | LUFS, dB | ui lane | tracklog, ui lane | one entry per `res`; null = not heard; rounded to 0.1 |
| `/library` `fields[name]` | number[] | as stats | tracklog | ui playlog | values of the latest play per track for each name in `LIBRARY_FIELDS`, ascending |
| `/library` query `tap`, reply `tap` | string | - | ui playlog | tracklog | only plays measured on that tap (no `summary.tap` = `track`); echoed back. The page always asks for its current tap, so a percentile compares like with like |

## Invariants
- `ROWS * 4 === 1024` is not assumed anywhere; row count always comes from `ROWS`.
- `t_cols.db.length === n * ROWS`, same for `dx` and `dy`.
- `t_radar` arrays have `RADAR_BANDS` values; `ee.h` and `ee.coh` have `XF_BANDS`.
- A `t_stats` is a snapshot: the page never mutates one, and the engine never keeps a reference to one it sent.
- A layout lists each visualizer id at most once; `sources.apps` is non-empty when mode is not `all`.
- A play file is never edited after the rename that created it; the index can be deleted and rebuilt from the files.

## UI views (shared/ui_context.ts)

The owner writes, everyone else reads through the view (FLOW-1). Methods return the latest value; nothing here is a copy to keep.

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `t_feed_view` | view | - | ui/feed | tiles, radar, lane, controls | stats, tempo and beat clock, radar and its eased copy, long-term spectrum, onset ring, loudness history, Easy Effects curve, stream status |
| `t_player_view` | view | s, dB | ui/nowplaying | lane, tiles, layout, controls, playlog | now playing, chain, track position, compensation, tap, sources |
| `t_library_view` | view | - | ui/playlog | tiles, controls | per-track means, library percentiles and medians, last play |
| `t_theme_view` | view | colour | ui/theme | every drawing folder | roles, ok/warn/bad, rgba, direction and frequency colours, palette lookup |
| `t_surface_view` | view | device px | ui/surface | every drawing folder | pixel ratio, font, canvas fitting, tag chips, frequency axis helpers |
| `t_view_view` | view | - | ui/view | tiles, spectrogram, layout, faces, controls | nerd level, depth per module, pause, tilt, gain, beat offset, fps, the radar's left–right map (`radar_map`; the page saves it as `radar.map`, `on` / `off`, per window: not a look key) |
| `t_tone_display t_loudness_history t_ee_curve t_stream_state` | shapes | - | ui/feed | tiles | the return types of `tone_display`, `loudness_history`, `ee_curve`, `stream_status` of `t_feed_view` |
| `t_tag` | shape | px | callers of `surface.tag` | ui/surface | one label chip: text, x, y, colour, alignment |
| `t_tile_deps` | bundle | - | ui/main | the tile folders | a tile's canvas, context and the views above |

## Terminal front end (shared/tui.ts, decision 016: proposed, the `tui/` folders are not written yet)

| Field | Type | Unit | Writer | Readers | Meaning |
|---|---|---|---|---|---|
| `CELL_W`, `CELL_H`, `TUI_DPR` | number | device px | shared | tui raster, glyph | one terminal cell is 12 x 24 device px; a row of cells is 9 css px, so the pixel ratio is 24 / 9 |
| `GLYPH_SETS`, `t_glyph_set` | table | - | shared | tui glyph, the user | how a cell shows a picture: `sext` (2x3, default), `oct` (2x4), `quad` (2x2), `half` (1x2), `braille` (2x4 dots) |
| `COLOUR_OWN`, `ATTR_BOLD`, `ATTR_DIM` | number | - | shared | tui term | a colour is 0xRRGGBB, `COLOUR_OWN` (-1) the terminal's own fg or bg; attribute bits of a cell |
| `t_grid` | shape | cells | tui term | tui glyph, frame, term | the screen or a part of it, row after row: code point (`ch`, 0 = right half of a wide character), `fg`, `bg`, `attr` |
| `t_box` | shape | cells | tui deal | tui frame, glyph | a rectangle of cells: `col`, `row`, `cols`, `rows` |
| `t_pixels` | shape | device px | tui raster | tui glyph | a picture's RGBA, straight alpha, row after row; alpha 0 where nothing was drawn |
| `t_raster_text` | shape | cells | tui raster | tui glyph | one `fillText` of a picture, placed on its cell grid: `col`, `row`, `text`, `fg`, `bold` |
| `t_run` | shape | - | tui term | tui frame | a run of text in one style: `text`, `fg`, `attr` |
| `t_key` | shape | cells | tui term | tui main | a key (`name`) or a mouse event (`kind`, `col`, `row`, `button`) |
| `t_tui_colours` | shape | colour | tui world | tui frame, term | the frame's colours from the theme's roles: `fg`, `dim`, `hot`, `warn`, `bad`, `line` |

## Types covered above

`t_quality t_chord_hit t_roman t_neck_names t_prog t_mode t_neck t_chord_step`: the theory answers inside `t_stats` (`roman`, `func`, `kind`, `timeline`, `prog`, `mode`, `neck`, `chordQ`). `t_method t_ok_reply t_request_bodies t_reply_bodies t_update_setting`: the shapes of the HTTP table above. `t_slot t_sources t_grid_cell`: the layout file rows above. `t_look_file t_look_event t_boot`: the look settings and the boot id (`look` and `boot` events, `PUT /look`). `t_now t_chain_plugin t_vis t_theme_changed t_update_info t_event_name t_event_payload`: the server events above. `t_bal_band t_width_band t_tone_smooth`: the rows of `BAL`, `WIDTH_BANDS` and `TONE_SMOOTH` (name, long-term s, balance s, centroid s). `t_cell t_speed t_tile_view t_tile t_drawer`: what a tile folder hands to the page (`shared/tile.ts`): `p` 0..3 is the priority of a face cell (0 printed on the picture, 1 headline, 2 detail, 3 deep); `speed` is `fast` (60 fps cap) or `slow` (30 fps cap); `em` (the header words, text) and `nums` (the one-line numbers, html) of a `t_tile_view` are arrays of parts, the most important first: the page shows the leading parts that fit, each whole, and drops the rest from the right; `level` 0 ok, 1 warn, 2 alert. `t_lane_json t_track_summary`: the play log rows above. `t_to_worker t_stream_status t_dsp_load`: the worker rows above.
