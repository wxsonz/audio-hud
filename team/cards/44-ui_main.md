# Card 44: ui/main.ts, the browser's wiring file

model: sonnet
wave: 3
depends on cards: 05 (ui/format), 06 (ui/theme), 07 (ui/surface), 08 (ui/view), 09 (ui/page), 23 (ui/audio_clock), 24 (ui/feed), 25 (ui/nowplaying), 26 (ui/playlog), 27 (ui/lane), 28 (ui/spectrogram), 29 (ui/radar), 30 (ui/tile_loudness), 31 (ui/tile_rhythm), 32 (ui/tile_tone), 33 (ui/tile_stereo), 34 (ui/tile_harmony), 35 (ui/tile_track), 36 (ui/tile_chain), 37 (ui/faces), 38 (ui/hover), 39 (ui/layout), 40 (ui/controls), 41 (ui/schedule), 42 (ui/winbar) (all built and green before you start)

## You may edit only
- `ui/main.ts`, `tests/ui/main/**`

## Read first
- `team/COMMON.md`, `shared/ui_context.ts`, `shared/tile.ts`, every `ui/*/CONTRACT.md`, the old `hud.ts` lines 127-151 and 2043-2084 (bootstrap)

## Job
The one file that creates every ui owner, hands each its dependencies and starts the page (SHAPE-4). It reads like a table of contents: create, wire, start. It holds no rules.

## Order of the list
1. `page_dom(document)`; `store = lib_store_create('audio-hud', localStorage)`
2. `theme_create`, `surface_create`, `view_create`
3. the owners of data: `feed_create`, `nowplaying_create`, `playlog_create`, `lane_create`, `spectrogram_create`, `radar_create`
4. the tiles: the seven `tile_*_create` with `deps_for(id)` built from the views; `faces_create`
5. `layout_create`, `hover_create`, `schedule_create` (drawers = spectrogram, radar, lane and every tile; `clocks`, `glide`, `shown` from the owners), `controls_create`
6. the worker: `new Worker('/ui/audio_clock/worker_entry.ts', { type: 'module' })`; `worker.onmessage` calls `feed.on_message`; `post_worker` is `worker.postMessage`
7. the glue callbacks (each one line or two, listed here so the card is complete):
   - `feed.on_cols`: if its `first_hop` jumped, `spectrogram.add_gap(gap)`; then `spectrogram.add_columns`, `schedule.mark(['spec'])`
   - `feed.on_lane`: `lane.add_points`; `schedule.mark(['lane','loud'])`
   - `feed.on_stats`: `playlog.on_stats(s, player.is_playing())`; `refresh_text()` (below) when on screen; `hover.refresh()`
   - `refresh_text()`: lane text via `lane_text` into `page_set_text/html`; for each tile `page_set_tile(dom, tile.view(s))` and `faces.layout(id, tile.cells(s))` (replaces old `updateText`)
   - `nowplaying.on_track_change`: `playlog.on_track_change`, `lane.start_track`, `worker reset`
   - `playlog.on_ghost`: `lane.set_ghost`
   - `nowplaying.on_vis`: `schedule.set_on_screen`; pointer or focus events call `schedule.note_visible`
   - `nowplaying.on_chain_change`: `layout.apply()`
   - `nowplaying.on_theme` and start-up: `fetch('/theme')` then `theme.resolve(text)` (no timer: decision 007); `theme` change calls `schedule.mark_all`, `spectrogram.redraw`
   - `apply_view()` (for controls): the `nerd`/`full` classes on `#app`, `d1`/`d2`/`focus` on the modules, `layout.apply()`, `refresh_text()`, `schedule.mark_all()`
   - `ResizeObserver` on `#main`, every `.mod`, the lane wave and each tile canvas calls a coalesced `resize_all()` (`surface.update`, `surface.fit` per canvas, `spectrogram.resize`, `radar.resize`, `schedule.mark_all`) (old `layout()` and `queueLayout`)
8. start: `winbar_start`, `layout.load()` then restore `sources` through `nowplaying.set_sources`, `nowplaying.connect()`, `playlog.refresh_library()`, `schedule.mark_all()`. The first frame is requested by `mark_all`: there is no `requestAnimationFrame(frame)` call here.

## Proof
- `tests/ui/main/main.test.ts`: build `main` against a small fake DOM and fake worker; assert a `stats` message marks the tiles, and that with no message and no input no frame is requested (the idle rule).
- `npm run check:folder ui` (all of `ui/`) and `npm run build` (the import graph resolves).
- PROOF-10 for the human, not for you: `./audio-hud`, look at every tile (the integration card lists what to check).

## Do not
- put drawing, parsing or rules here; edit any `ui/<job>/` folder; keep the old `hud.ts` alive (the integration card deletes it)

## Done when
`ui/main.ts` is a flat list, `npm run check:folder ui` passes, the page loads in headless Chromium against `server/main.ts` with no console error (`chromium --headless=new --disable-extensions --dump-dom http://127.0.0.1:PORT/` shows the lane and tiles).


## Carried over from finished cards
- card 07 (ui/surface): `surface.update()` returns true on its first call after create (the old `lastDpr = 0`); keep OR-ing it into the frame's force-redraw flag, as the old layout code did.
- card 38 (ui/hover): `hover_create` deps need `viewport: () => ({ w: innerWidth, h: innerHeight })` (window size comes in through deps). A readout is `(x, y) => string`, with no canvas argument.
- card 26 (ui/playlog): call `playlog.on_track_change` BEFORE resetting the lane (it reads `lane_json()` synchronously), and do the worker reset yourself, as the old `onNow` did; playlog doesn't.
- card 06 (ui/theme): no polling any more (decision 007). On the SSE `theme` event, pass its text to the theme's `resolve`; the theme folder has no timer or fetch.
- card 09 (ui/page): the page is `ui/page/index.html` + `ui/page/style.css`, loading `/ui/main.ts`.
- card 24 (ui/feed): a `status` message with state "live" and no `tap` keeps the feed's previous tap (initially ""); the old code fell back to hud.ts's global `tap` — pass the current tap from nowplaying if needed. The old `ee` handler also called `judgeEE()`; call it from here on the feed's ee callback.
- card 39 (ui/layout): at start `layout.load()`, then `layout.apply()`, then restore sources from the returned file (old `focus = -1; applyMods()`); call `layout.apply()` from on_change / apply_view. Edits already debounce-save.
- card 27 (ui/lane): `lane_text`'s input changed (CONTRACT): no `chain_line` / `listened_pos`; pass `tempo: feed.tempo()` and `stream: feed.stream_status()`; the chain comes from `player.chain()`.
- card 28 (ui/spectrogram): call `spectrogram.resize()` once at start-up (state starts 1x1). Its `draw` already returns early while `view.paused()` (pending columns are kept and painted on unpause), so the schedule needn't check paused for it.
- card 40 (ui/controls): its deps gained `palette_name`, `clear_ee` (feed.clear_ee), `viewport` and `later(ms, fn)` (setTimeout at the edge); call `controls.install(window)` AFTER layout is created (drag listeners use `layout.defs()`). Layout edits already run on_change, so the extra apply_view after them is harmless.
- card 23 (ui/audio_clock): start `new Worker("/ui/audio_clock/worker_entry.ts", { type: "module" })`; `worker.onmessage = (ev) => feed.on_message(ev.data)`; send `{t:"start", q}` (q from nowplaying, e.g. `tap=track` / `tap=apps&only=a,b`; `tap` alone is gone) at start-up and on every source change, `{t:"reset"}` on a track change (after `playlog.on_track_change`), `{t:"gain", db}`, `{t:"pause", on}`, `{t:"heard", on}`. While silent the worker posts nothing (timers stop), and `cols.first_hop` jumps by the silent hops it skipped.
  - THE HUMAN CHOSE (decision 007): on silence the spectrogram HOLDS its last picture. So on a `first_hop` jump caused by skipped silence, do NOT call `spectrogram.add_gap` for it (that would scroll the picture to blank, the old behaviour). Just `add_columns` the new ones. Keep `add_gap` for nothing else unless a contract says so.
  - Lane points are not posted during silence: the lane shows those seconds as "not heard", which matches the old lane (it skipped points under -70 dB).
