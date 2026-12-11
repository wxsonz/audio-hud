# CONTRACT: ui/tile_tone/

## Job
Show tonal shape: the long-term spectrum against pink with tilt, centroid, rolloff and bandwidth, and the 8 balance bands against pink.

## Owns
- `tile_tone.ts` (tone), `tile_balance.ts` (balance)

## Publishes (others may use this, and only this)
- `tile_tone_create(deps_for) -> t_tile[]`: one `t_tile` per id (`tone`, `bal`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header words and numbers as parts, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Uses
- `shared/ui_context.ts`: `t_tile_deps` and the views
- `shared/`: `t_tile t_tile_view t_cell` and constants
- `ui/format`: the `format_*` functions
- `ui/faces`: `face_cell`, `face_flag` (the cell builders)

## Behaviours (one test each, tests/ui/tile_tone/)
- **B1** Tone plots the long-term spectrum minus its 100 Hz-10 kHz mean on a +-24 dB axis, with the tilt line, and centroid, 95 % and bandwidth markers, one label row each so labels never meet; a label sits right of its line, left of it when it would pass the right edge, never outside the canvas, and is drawn after every rule on a plate of the background; the `tilt … dB/oct` label too sits on a plate (its width plus 2 px, one row high), so the spectrum's line does not run through it; wall bandwidth is warn.
- **B2** Balance draws 8 bars of `bal` clamped to +-12 dB, colour bad above 9, warn above 6, else subtle; the library median is a tick on each bar; a value shown on a bar sits just past its end (above an up bar, below a down bar), or 3 px past the median's tick when the tick would run through it there (from 2 px before its near edge to 2 px past its far edge, the text 9 px high; before: the tick struck through the number); names shorten to `su ba mu bx hk pr si ai` on narrow tiles.
- **B3** `view` returns parts, most important first: for tone `[<bright word>, <texture word>]` and `[<centroid>Hz, roll …, flat …]`; for balance one part per hot word or `[even]`, one part per top-3 deviation, level 2 above 9 dB, 1 above 6; nothing heard gives `[]`.
- **B4** When `stats()` is null, then `draw` shows the empty frame (grid, axes, ticks) and `view` / `cells` are not called.
- **B5** `cells(s)` returns the same cells, in the same order and priorities, as the old `face*` function (compare the `h` strings and `p` values on a stats object taken from `tests/golden/data/engine_*.json`).
- **B6** `readout` returns the same text as the old branch of `readout()` for the same state.

## Rules here
- Read state only through the views in `deps` (FLOW-1); write only this tile's canvas.
- A tile is a list of numbered steps per function (CODE-3); a function over 60 lines is reviewed, not necessarily split (CODE-2).

## Done when
- `npm run check:folder ui/tile_tone` passes.
