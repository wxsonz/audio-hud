# CONTRACT: ui/schedule/

## Job
Decide when each canvas redraws: only when something it shows changed, at its speed cap, and never while nothing changes.

## Owns
- `schedule.ts`; the dirty set, the frame request, the last-draw times, the on-screen flag

## Publishes (others may use this, and only this)
- `schedule_create(deps) -> t_schedule`: `deps = { drawers, shown, clocks, glide, spec_pending, request_frame, cancel_frame, set_timer, clear_timer, now_ms, visible, on_frame }`
- `t_schedule.mark(ids)`, `mark_all()`: say a canvas changed; requests a frame if none is pending and drawing is allowed
- `t_schedule.set_on_screen(on)`: KWin's `vis`; false stops everything, true marks all and starts
- `t_schedule.note_visible()`: the window became visible or got the pointer/focus (marks all, starts)
- `t_schedule.pending() -> boolean`: a frame is requested (tests)
- `t_schedule.waiting() -> boolean`: the one timer is armed, a canvas is dirty but not due yet (tests)

## Uses
- `shared/`: `t_drawer`, `t_speed`

## Behaviours (one test each, tests/ui/schedule/)
- **B1** When nothing is dirty, no clock is running and nothing glides, then no frame is requested: the page has no timer and no animation frame (TS-10, decision 007).
- **B2** When `mark(ids)` is called, then a frame is requested; the frame draws each dirty, shown drawer once: `fast` drawers at most every 1000/60 - 1 ms, `slow` ones at most every 1000/30 - 1 ms; a drawer not yet due stays dirty and no frame is requested for it: one one-shot timer (`set_timer`) is armed for `LEAD_MS` (4 ms) before the earliest due time of what waits, and when it fires the frame is requested (inside the last 4 ms a frame is requested at once). A mark that is due earlier than the armed timer re-arms it; a mark due now cancels it and requests a frame. At most one timer is armed at a time (decision 010).
- **B3** When the window is hidden (`visible()` false), then a dirty drawer draws at most once a second (PLAN.md rule 3).
- **B4** When `set_on_screen(false)` is called, then no frame is requested and none runs; the spectrogram keeps its history; `set_on_screen(true)` marks everything and draws once (PLAN.md rule 3, KWin).
- **B5** When the pointer moves or the window gets focus while off screen, then `note_visible()` makes it draw again (PLAN.md rule 3: pointer and focus override).
- **B6** While `clocks()` returns ids (beat grid, bar playhead, live chord, the lane playhead) or `glide(dt)` says a group still moves, those ids are marked again at each frame that runs, and the next frame is asked for when the first of them is due again (B2's timer), not on every vsync: a playing page at 60 fps on a 190 Hz panel runs about 60 frames a second, not 190. When both are empty the frames stop by themselves.
- **B7** Drawers that are not shown (not in `shown()`) are removed from the dirty set at once; `mark_all` on a layout change brings them back.
- **B8** A full redraw of everything happens when `mark_all` is called (input, layout, theme, data events) and NOT on a timer.

## Fields (what "changes" means per canvas)
The page marks a canvas through `mark(ids)` when the data it shows arrives; schedule itself only adds what `clocks()`, `glide()` and `spec_pending()` say.
- spec: new columns (`spec_pending()`) or a palette, gain, tilt, resize or theme change
- radar: new radar arrays, then about 1 s more (through `glide`) while the trail fades
- loud: a new lane point or stats
- rhythm: new onset values or tempo; while playing with a locked tempo (beat clock, in `clocks()`)
- neck: new stats or tempo; while playing with a bar clock (`clocks()`)
- tone, bal, stereo: stats or long-term data, or a glide still moving (`glide()`)
- harm, scale, track: stats
- func: stats; while playing with chords the live chord grows (`clocks()`)
- chain: an `ee` message or a `chain` event
- lane: a lane point, a `now` event; while playing the playhead (`clocks()`)
- every canvas: any pointer, key, wheel or context-menu event, a layout or theme change, a resize, becoming visible again (`mark_all`, `note_visible`)

Unknown ids and ids not in `shown()` are ignored by `mark`. A drawer's `dt_s` is the time since its own last draw, at most 0.25 s (0.25 s for its first draw). `on_frame(true, ts)` is called only for a frame that drew something. `vis.on` (shared/FIELDS.md) is `set_on_screen`.

## Rules here
- No `setInterval`, no `setTimeout` loop, no always-on `requestAnimationFrame`. The one allowed timer is the one-shot of B2: armed only while a canvas is dirty and not yet due, cleared by `set_on_screen(false)`, never armed when nothing is dirty (B1). `request_frame`, `set_timer`, `clear_timer` and `now_ms` come in as `deps` so a test drives frames and timers by hand; `now_ms` shares the time base of the frame time.
- Does not know what a tile is: it gets `t_drawer`s.

## Done when
- `npm run check:folder ui/schedule` passes.
