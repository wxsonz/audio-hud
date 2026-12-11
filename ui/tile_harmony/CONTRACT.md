# CONTRACT: ui/tile_harmony/

## Job
Show harmony: the circle of fifths with chroma and key, the chord functions with named progressions, and the scale and mode degrees.

## Owns
- `tile_harmony.ts` (circle), `tile_functions.ts` (roman numerals, progressions), `tile_scale.ts`, `harmony_notes.ts` (the explanation tables)

## Publishes (others may use this, and only this)
- `tile_harmony_create(deps_for) -> t_tile[]`: one `t_tile` per id (`harm`, `func`, `scale`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (the header words and the numbers line, each as parts most important first; warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_harmony/)
- **B1** Harmony draws 12 wedges in circle-of-fifths order, filled by chroma, chord tones outlined, the key root dotted (fg: red is for problems), the chord name in the middle when the score is above 0.6.
- **B2** Functions draws the live chord, the last 8 held chords as a strip of roman numerals coloured by function (tonic cyan, subdominant yellow, dominant, secondary, borrowed, chromatic), and the line under it (B10); the live chord grows with time while playing.
- **B3** Scale draws 12 degree bars above the tonic from `prof`, the mode's notes outlined and its colour note lit, the degree names and notes under the bars; it writes no mode on the picture, even with the cells shown: the tonic, mode and colour note are the header's (before: a `<tonic> <mode> · <colour>` chip on the first bar).
- **B4** The explanation tables `FUNC_NOTE`, `PROG_NOTE`, `PROG_APPROX`, `MODE_NOTE`, `DEG` move unchanged (they are data: FLOW-4) into `harmony_notes.ts`.
- **B5** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B6** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B7** `readout` returns the same text as the old branch of `readout()` for the same state.
- **B8** `view(s)` gives the header words and the numbers as parts, most important first: harmony `[key, camelot]` / `[chord, r, tune]`; functions the progression (Japanese name first, "≈ " when near, its bracket a part of its own) else `[roman, function]` / `[chord = roman, function]` (the progression is the header's, never repeated in the numbers); scale `[tonic mode, bracket]` / `[colour note, tonic]`.
- **B9** A chord of the strip shows its numeral only when the measured text fits inside its block with 2 px of air each side; otherwise that block has no label (the hover tells it).
- **B10** The line under the strip says only what the header does not: the chords heard of the matched progression; an unnamed loop (all in the header) draws no line; none yet says "no named progression yet".
- **B11** Every note name of the circle reads at a contrast of 4.5:1 or more against its wedge (theme roles: subtle or fg on unlit wedges, bg on lit ones); unlit wedges fill up to the most accent a fg name still reads on, lit ones (chroma above 0.6) from the least a bg name reads on, so the lit stand out.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).
- The strip animation state (`tlW` etc.) is the one allowed per-frame state; it lives in the tile object (decision 002).

## Done when
- `npm run check:folder ui/tile_harmony` passes.
