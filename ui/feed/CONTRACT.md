# CONTRACT: ui/feed/

## Job
Hold the latest analysis data from the worker and the eased copies the tiles draw, and say which canvases each message makes dirty.

## Owns
- `feed.ts` (messages in, latest values), `feed_glide.ts` (the display copies and `glide_step`), `feed_marks.ts` (the table: message to canvas ids)

## Publishes (others may use this, and only this)
- `feed_create(deps) -> t_feed`: `deps = { now_ms, mark, on_cols, on_lane, on_stats }`; `t_feed` = `t_feed_view` plus the requests below
- `t_feed.on_message(msg: t_from_worker)`: store it, forward `cols` and `lane` through the callbacks, mark the canvases of `feed_marks`
- `t_feed.glide_step(dt_s) -> { tone, bal, stereo }`: move every display copy toward its target; each flag says that group is still moving
- `t_feed.set_tone_glide(on)`: false draws the long-term spectrum, the balance and the tone numbers as they come (smoothing off); true (the start) glides them
- `t_feed.set_offset_ms(ms)`: the visual beat offset (from `ui/view`), applied to `beat_wall_ms` and `bar_wall_ms`
- `t_feed.clear_ee()`: forget the Easy Effects curve (nerd mode off)

## Uses
- `lib/`: `lib_ease lib_is_finite`
- `shared/`: constants, types `t_from_worker`
- `shared/ui_context.ts`: `t_feed_view`

## Behaviours (one test each, tests/ui/feed/)
- **B1** When `stats` arrives, then `stats()` is the new snapshot, `long_term_db()` the new `lt`, `dsp_load()` its load, `on_stats` is called once, and `loud rhythm tone bal stereo harm func scale neck track` are marked.
- **B2** When `radar` arrives, then `radar()` has the three arrays and `radar stereo` are marked; `odf` appends to the ring and marks `rhythm`; `tempo` sets the tempo and the beat clock and marks `rhythm neck`; `ee` marks `chain`.
- **B3** `beat_wall_ms` = now - sinceBeat * 1000 + offset, or NaN; `bar_wall_ms` and `bar_ms` from `stats.neck` the same way.
- **B4** When `glide_step` is called, then each display value moves by `ease(dt, tau)` of the gap (tau 0.07 s for 10 Hz data, 0.02 s for radar) and a group's flag is true only while a step exceeds its epsilon (a NaN-to-number change counts; NaN staying NaN does not, so silence settles).
- **B5** When `cols` or `lane` arrives, then the callback gets it unchanged; the feed keeps no copy of columns (the spectrogram owns them).
- **B6** `loudness_history()` is a 200-entry ring of M, S, peak per lane point; `odf()` a 1024-entry ring; the newest is at `(count - 1) % length`.
- **B7** When `status` arrives, then `stream_status()` reflects it (`track` live|reconnecting|off, `heard`, `tap`, `sink`, `desc`).
- **B8** When `set_tone_glide(false)` is called, then one `glide_step` puts the long-term spectrum, the balance and the tone numbers on their targets (their flags then go false); the radar and the stereo side still glide; `set_tone_glide(true)` brings the glide back.

## Rules here
- FLOW-1: only the feed writes this data; tiles read through `t_feed_view`.
- The message-to-canvas table is data (FLOW-4), in `feed_marks.ts`.

## Done when
- `npm run check:folder ui/feed` passes.
