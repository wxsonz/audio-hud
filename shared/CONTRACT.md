# CONTRACT: shared/

## Job
Hold the constants, tables and data shapes that more than one folder or process reads (SHAPE-4).

## Owns
- `audio_constants.ts`, `tables.ts`: numbers and rows (FLOW-4)
- `analysis.ts`: what the engine publishes (`t_stats`, `t_lane`, ...)
- `worker_messages.ts`, `sse_events.ts`, `http_routes.ts`: everything that crosses a process
- `layout_json.ts`, `track_log.ts`: the two files the user keeps
- `tile.ts`: the object a ui tile folder hands to the page (its `view`: the header words and the numbers line, each as parts, the most important first)
- `ui_context.ts`: the read-only views ui folders give each other (DOM-typed: imported as `shared/ui_context.ts`, only by `ui/` and `tests/ui/`)
- `FIELDS.md`: one row per shared field (FLOW-9)

## Publishes (`index.ts`, and only this)
- constants `RATE HOP BLOCK ROWS FMIN FMAX LOG_SPAN RADAR_BANDS RADAR_FLOOR NECK_SUB ORATE OLEN BPM_MIN BPM_MAX NB XF_BANDS`
- tables `NOTES BAL WIDTH_BANDS PRIOR LIBRARY_FIELDS ROUTES`
- every `t_*` type listed in `FIELDS.md`

## Uses
- nothing. No other folder, no `node:*`, no DOM (a check enforces it).

## Behaviours
- **B1** The constants and tables equal the ones in the old `dsp.ts`: `tests/golden/shared.test.ts` (PROOF-3).
- **B2** Every exported `t_*` type has a row in `FIELDS.md` (check `fields_doc`).
- **B3** Nothing here has logic. A table is data; a type is a shape.

## Rules here
- A change here is a decision made first (SHAPE-4, PLAN-5): contract, then tests, then the code under it.
- Property names of `t_stats` and `t_track_summary` keep their spelling: they are keys of files already on the user's disk (decision 004).
- Units go in names when they could be confused (`_ms`, `_s`, `_db`) in new fields; old keys are described in `FIELDS.md`.

## Done when
- `npm run check:folder shared` passes and `tests/golden/shared.test.ts` passes.
