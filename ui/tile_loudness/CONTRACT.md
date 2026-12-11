# CONTRACT: ui/tile_loudness/

## Job
Show loudness and dynamics: the 20 s history of M, S and peak, the I line and the LRA band.

## Owns
- `tile_loudness.ts`; the draw code, face cells, header words and hover text of the LOUD tile

## Publishes (others may use this, and only this)
- `tile_loudness_create(deps_for) -> t_tile[]`: one `t_tile` per id (`loud`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header word, numbers line, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_loudness/)
- **B1** The history draws M (accent), S (fg) and peak (subtle) over 20 s at 100 ms steps, the peak held 400 ms; the area between peak and M is shaded; I is a dashed line; the LRA band is shaded; rules at 0, -14 (accent), -28 (and -42, B6).
- **B2** `view` says `clipping!` when clips, `over 0 dBTP` when TPmax above 0, else the PLR word; level 2 for clips or over, 1 when PLR is under 8, else 0. The numbers line is six parts, the most important first: M, S, I, LRA, TP, the distance to the streaming level; a narrow tile drops them from the end, whole (ui/page).
- **B3** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B4** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B5** `readout` returns the same text as the old branch of `readout()` for the same state.
- **B6** When everything shown (M and S of the 20 s) stays above -26, then the scale ends at -28, so music at the streaming level fills the picture (before: the scale always ended at -42 and the music sat in the top third); when a sample of M or S comes lower, it ends at -42, with that rule and its label, for as long as the sample is shown.
- **B7** The legend has the top row (13 px) to itself: no rule, band or line of the history is drawn in it, even at 0 dB (before: the legend lay over the peaks).

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).

## Done when
- `npm run check:folder ui/tile_loudness` passes.
