# CONTRACT: ui/nowplaying/

## Job
Follow the player and the PipeWire chain over server events, and decide the capture source and the volume compensation.

## Owns
- `nowplaying.ts`; the capture source (`tap`, `sources`) and the compensation sent to the worker

## Publishes (others may use this, and only this)
- `nowplaying_create(deps) -> t_nowplaying`: `t_nowplaying` = `t_player_view` plus the requests below; `deps = { open_events, post, store, mark_all, now_ms, on_track_change, on_vis, on_chain_change, on_theme, on_update, on_look, on_boot }`
- `t_nowplaying.connect()`: open `/events`, handle `now`, `chain`, `vis`, `theme`, `update`, `look`, `boot`
- `t_nowplaying.set_tap(tap)`, `set_sources(sources)`, `restart_source()`: change what is captured, tell the worker (`reset` then `start`)
- `nowplaying_source_query(tap, sources) -> string`: `tap=track` or `tap=apps&only=a,b` (pure)
- `nowplaying_gain_db(...)`: pure rule for the compensation

## Uses
- `shared/`: `t_now t_chain t_sources t_to_worker`
- `lib/`: `lib_clamp lib_is_finite lib_store_create`

## Behaviours (one test each, tests/ui/nowplaying/)
- **B1** When `now` arrives with a new, non-empty `trackid`, then `on_track_change(previous, next)` runs once, the worker gets `reset`, and the volume rule is re-evaluated.
- **B2** `track_pos_s()` is `position` plus the seconds since `at` while Playing, limited to `0..length`; NaN when `position` is unknown.
- **B3** When Spotify's stream plays alone on the tap (playing, not corked, included by the sources, no other app mixed in) and its volume is at least 1 %, then the compensation is `-volumeDb` (only for tap `track` or an app source); else 0. A change above 0.01 dB posts `gain`.
- **B4** When `chain.ee.active` flips, then `on_chain_change` runs (the layout shows or hides CHAIN).
- **B5** When `vis` arrives and the page is not embedded (`?embed`), then `on_vis(on)` runs; embedded pages ignore it.
- **B6** When `set_sources` or `set_tap` is called, then `/pcm` is restarted through the worker with the new query; `tap` is saved in the store; the launcher's `?tap=` wins over the store at start.
- **B7** When a `theme` event arrives, then `deps.on_theme()` runs (the page refetches `/theme`).
- **B8** When a `now` event repeats the last one of a player that is not Playing (every field equal, only `at` newer), then nothing is marked for redraw: the server repeats `now` every 5 s, and idle draws nothing (decision 007).
- **B9** When an `update` event arrives, then `on_update(json_text)` runs with its text unchanged (ui/update reads it); a `look` event goes to `on_look(json_text)` the same way (ui/look reads it), and a `boot` event to `on_boot(json_text)` (ui/update reads it).

## Rules here
- FLOW-1: this folder writes `tap`, `sources` and the compensation; `controls` and `layout` ask through the requests.
- A bad JSON event is ignored, never thrown.

## Done when
- `npm run check:folder ui/nowplaying` passes.
