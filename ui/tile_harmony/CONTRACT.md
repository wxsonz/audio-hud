# CONTRACT: ui/tile_harmony/

## Job
Show harmony: the circle of fifths with chroma and key, the chord functions with named progressions, and the scale and mode degrees.

## Owns
- `tile_harmony.ts` (circle), `tile_functions.ts` (roman numerals, progressions), `tile_scale.ts`, `harmony_notes.ts` (the explanation tables)

## Publishes (others may use this, and only this)
- `tile_harmony_create(deps_for) -> t_tile[]`: one `t_tile` per id (`harm`, `func`, `scale`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header word, numbers line, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_harmony/)
- **B1** Harmony draws 12 wedges in circle-of-fifths order, filled by chroma, chord tones outlined, the key root dotted (fg: red is for problems), the chord name in the middle when the score is above 0.6.
- **B2** Functions draws the live chord, the last 8 held chords as a strip of roman numerals coloured by function (tonic cyan, subdominant yellow, dominant, secondary, borrowed, chromatic), and the matched progression name (Japanese name first when present); the live chord grows with time while playing.
- **B3** Scale draws 12 degree bars above the tonic from `prof`, the mode's notes outlined and its colour note lit.
- **B4** The explanation tables `FUNC_NOTE`, `PROG_NOTE`, `PROG_APPROX`, `MODE_NOTE`, `DEG` move unchanged (they are data: FLOW-4) into `harmony_notes.ts`.
- **B5** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B6** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B7** `readout` returns the same text as the old branch of `readout()` for the same state.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).
- The strip animation state (`tlW` etc.) is the one allowed per-frame state; it lives in the tile object (decision 002).

## Done when
- `npm run check:folder ui/tile_harmony` passes.
