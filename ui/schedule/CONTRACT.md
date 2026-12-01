# CONTRACT: ui/schedule/

## Job
Decide when each canvas redraws: only when something it shows changed, at its speed cap, and never while nothing changes.

## Owns
- `schedule.ts`; the dirty set, the frame request, the last-draw times, the on-screen flag

## Publishes (others may use this, and only this)
- `schedule_create(deps) -> t_schedule`: `deps = { drawers, shown, clocks, glide, spec_pending, request_frame, cancel_frame, now_ms, visible, on_frame }`
- `t_schedule.mark(ids)`, `mark_all()`: say a canvas changed; requests a frame if none is pending and drawing is allowed
- `t_schedule.set_on_screen(on)`: KWin's `vis`; false stops everything, true marks all and starts
- `t_schedule.note_visible()`: the window became visible or got the pointer/focus (marks all, starts)
- `t_schedule.pending() -> boolean`: a frame is requested (tests)

## Uses
- `shared/`: `t_drawer`, `t_speed`

## Behaviours (one test each, tests/ui/schedule/)
- **B1** When nothing is dirty, no clock is running and nothing glides, then no frame is requested: the page has no timer and no animation frame (TS-10, decision 007).
- **B2** When `mark(ids)` is called, then a frame is requested; the frame draws each dirty, shown drawer once: `fast` drawers at most every 1000/60 - 1 ms, `slow` ones at most every 1000/30 - 1 ms; a drawer not yet due stays dirty and keeps a frame requested.
- **B3** When the window is hidden (`visible()` false), then a dirty drawer draws at most once a second (PLAN.md rule 3).
- **B4** When `set_on_screen(false)` is called, then no frame is requested and none runs; the spectrogram keeps its history; `set_on_screen(true)` marks everything and draws once (PLAN.md rule 3, KWin).
- **B5** When the pointer moves or the window gets focus while off screen, then `note_visible()` makes it draw again (PLAN.md rule 3: pointer and focus override).
- **B6** While `clocks()` returns ids (beat grid, bar playhead, live chord, the lane playhead) or `glide(dt)` says a group still moves, those ids are marked again each frame; when both are empty the frames stop by themselves.
- **B7** Drawers that are not shown (not in `shown()`) are removed from the dirty set at once; `mark_all` on a layout change brings them back.
- **B8** A full redraw of everything happens when `mark_all` is called (input, layout, theme, data events) and NOT on a timer.

## Rules here
- No `setInterval`, no `setTimeout` loop, no always-on `requestAnimationFrame`. `request_frame` and `now_ms` come in as `deps` so a test drives frames by hand.
- Does not know what a tile is: it gets `t_drawer`s.

## Done when
- `npm run check:folder ui/schedule` passes.
