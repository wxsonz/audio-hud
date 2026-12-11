# CONTRACT: ui/tile_stereo/

## Job
Show stereo width: side share per band coloured by pan, with the mono-bass zone.

## Owns
- `tile_stereo.ts` (the t_tile and the list), `tile_stereo_draw.ts` (the picture), `tile_stereo_text.ts` (view, cells, readout)

## Publishes (others may use this, and only this)
- `tile_stereo_create(deps_for) -> t_tile[]`: one `t_tile` per id (`stereo`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header words and numbers as parts, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_stereo/)
- **B1** Each of the 72 radar bands draws a column from `stY(side)` to the floor, side = `(1 - y) / 2` of the eased radar, colour from `dir_rgb`, alpha `0.25 + 0.75 * level`; the accent line is the whole-mix side share.
- **B2** The 20-120 Hz zone is shaded; ticks at 100, 1k, 10k; scale words narrow / wide / very wide at 0.15 / 0.3 / 0.5 and `mono` are drawn after the bars and the accent line (its `side` label after them), each on a plate of the background just its size.
- **B3** `view` returns parts: `[<width word>]` (`[]` when not heard) and `[side n%, corr x, <120 n%]`; level 2 when mono loss above 3 dB or side above 0.5, 1 above 1.5 dB.
- **B4** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B5** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B6** `readout` returns the same text as the old branch of `readout()` for the same state.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).

## Done when
- `npm run check:folder ui/tile_stereo` passes.
