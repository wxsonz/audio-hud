# CONTRACT: ui/tile_track/

## Job
Show the current track against your own play log: a six-axis radar of percentiles.

## Owns
- `tile_track.ts`

## Publishes (others may use this, and only this)
- `tile_track_create(deps_for) -> t_tile[]`: one `t_tile` per id (`track`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header words and numbers line in parts, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_track/)
- **B1** Six axes LOUD, PUNCH, DENSE, WIDE, BRIGHT, LOW; each value's radius is its library percentile, or its fixed range (centroid on a log scale) with fewer than 5 logged tracks; vertex labels carry the percentile. The radius leaves the names at the top and the bottom inside the canvas at any height (the names stand at 1.16 of it and are 11 px high from their middle; before: on a tile over 150 px high LOUD and WIDE were cut by the edge).
- **B2** `view`: the header part `play n` or `first play`; the numbers in parts, `library n tracks` first, then the fixed-range note under 5 as a part of its own (dropped first on a narrow tile); when the library is one tap's plays, `on <tap>` after `tracks`, and `no plays on <tap> yet` when that tap has none.
- **B3** `readout` names the axis nearest the pointer's angle, its value with unit, and `higher than n% of N logged tracks` (with `on <tap>` when the library is one tap's) or the fixed range.
- **B4** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B5** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B6** `readout` returns the same text as the old branch of `readout()` for the same state.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).

## Done when
- `npm run check:folder ui/tile_track` passes.
