# CONTRACT: ui/tile_rhythm/

## Job
Show rhythm: the onset function with the beat grid and tempo votes, the beat pulse, and the rhythm necklace.

## Owns
- `tile_rhythm.ts` (rhythm), `tile_neck.ts` (necklace)

## Publishes (others may use this, and only this)
- `tile_rhythm_create(deps_for) -> t_tile[]`: one `t_tile` per id (`rhythm`, `neck`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header word, numbers line, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

- `cells(s)` has a fixed signature, so the rhythm tile keeps the `now_ms` of its last `draw` and counts `next` (seconds to the next beat) from it; before the first draw `next` is `–`

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_rhythm/)
- **B1** The onset function draws the last 4 s, newest at the right, scaled to its maximum, columns under 0.02 skipped; the beat grid draws a line per predicted beat from `beat_wall_ms` and the period; the tempo votes draw as bars with the locked tempo in accent and a challenger in warn.
- **B2** The pulse is `exp(-phase * 6)` of the beat phase, from `beat_wall_ms` and `now_ms`; it flashes the circle and shows the BPM.
- **B3** The necklace draws three rings (low, mid, high at radii 0.42, 0.68, 0.94) with the active steps lit and a playhead from `bar_wall_ms` and `bar_ms`; names come from `stats.neck`. The groove's name is the header's: the picture has it only when the tile is too narrow for the header to show its first part (the title takes 110 px, a letter 6) and its cells are not shown (with them the header is wider than the picture and the cells name the layers), then under the ring, where the tile leaves 30 px under it; it is never written across the ring (before: always in its middle, across the polygons).
- **B4** `view` for rhythm: the tempo word's parts, and three parts `<bpm> BPM`, `locked | holding n? | listening…`, `raw x`; for neck: the groove name's parts (`four on the floor`, `backbeat`) and a part a layer, `low <name>`, `mid <name>`, `high <name>` (a layer without a name shows its `n hits`), or `needs a tempo lock`. A narrow tile drops parts from the end, whole (ui/page).
- **B5** `readout` for rhythm distinguishes the votes strip (`n BPM · vote v · prior p`), the onset plot and the pulse; for neck the step number, its beat label (`1e&a`) and per-layer percentages.
- **B6** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B7** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B8** `readout` returns the same text as the old branch of `readout()` for the same state.
- **B9** When the hand passes a lit step, its dot swells (×1.9 at the pass, fading over ~90 ms), glows, and a ring runs 9 px out from it and fades over 340 ms; an unlit step swells by 0.4 × its strength. It is a pure function of `now_ms` and the bar clock: no state, nothing without a bar clock.
- **B10** On a tile higher than wide the pulse has a row of its own above (its square is the smaller of 0.38 of the width and 0.22 of the height), and the onset plot and the votes take the whole width under it; wider than high it is beside them, as before (before: always beside, so a high narrow tile had a third of its width empty but for the disc). `readout` follows.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).

## Done when
- `npm run check:folder ui/tile_rhythm` passes.
