# CONTRACT: ui/tile_chain/

## Job
Show the Easy Effects chain: its measured transfer curve with coherence, and the stack facts.

## Owns
- `tile_chain.ts`

## Publishes (others may use this, and only this)
- `tile_chain_create(deps_for) -> t_tile[]`: one `t_tile` per id (`chain`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header words and numbers line in parts, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_chain/)
- **B1** The curve draws 63 segments across 64 bands on a +-12 dB axis, opacity from the coherence of both ends (0.15..1); the biggest coherent boost or cut above 0.5 dB is labelled.
- **B2** Without a curve it says `measuring Easy Effects…` on the track tap, `switch to the track tap (a)` otherwise, and nothing outside nerd mode.
- **B3** `view`: the header part is the preset and the LU difference between the heard and track stream, named (`Warm heard +3.0 LU`: heard minus track), or `EE <state>`; the numbers are three parts, `dsp n ms/hop`, `n %`, `fps n`.
- **B4** `readout` lists the plugins in order with `(off)` for bypassed ones, or the dB, coherence and alignment at the pointer's frequency.
- **B5** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B6** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B7** `readout` returns the same text as the old branch of `readout()` for the same state.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).

## Done when
- `npm run check:folder ui/tile_chain` passes.
