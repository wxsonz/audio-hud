# CONTRACT: ui/playlog/

## Job
Keep the per-track scope of the page: means while a track plays, the finished-track log post, the library and the last play.

## Owns
- `playlog.ts`; the per-track accumulators, `listened`, `played_at`, the library and the last play of the current track

## Publishes (others may use this, and only this)
- `playlog_create(deps) -> t_playlog`: `t_playlog` = `t_library_view` plus the requests below; `deps = { fetch_json, post_json, now_ms, on_ghost, lane_json, on_library, tap }`
- `t_playlog.on_stats(s, is_playing)`: add 0.1 s to `listened` while playing and sound > -70 dB; accumulate the means while heard and level > -60 dB
- `t_playlog.on_track_change(previous, next, last_stats, ctx)`: log `previous` if it has `listened >= 30` and heard; start a new scope; fetch `/track`
- `t_playlog.reset_means()`: forget the means (the `r` key); `t_playlog.refresh_library() -> Promise<void>`
- `playlog_summary(input) -> t_track_summary`: pure; `input` = `{ now, stats, means, listened_s, played_at, ctx }`

## Uses
- `shared/`: `t_track_summary t_play_record t_lane_json BAL`
- `lib/`: `lib_is_finite`

## Behaviours (one test each, tests/ui/playlog/)
- **B1** When a track ends with 30 s or more listened and sound heard, then `POST /log` is sent once with `{summary, lane}` and `refresh_library` runs after it.
- **B2** `mean(key)` is the mean of the values added for `key` since the scope started, NaN when none.
- **B3** `playlog_summary` has the same keys as the old `summary`: `TP` is the maximum, `PSR crest onsetRate centroid flatness slope side corr lowSide low bal0..7` are means, the rest are end values.
- **B4** `percentile(field, v)` is the share of library values below v, or NaN with fewer than 5 values or a non-finite v.
- **B5** `balance_medians()` is the median of `bal0..bal7` over the library last fetched (worked out when it arrives), or null when none is finite.
- **B6** When `/track` answers for the current track, then `track_info()` is its `plays` and `last`, and `on_ghost(lane)` gets the last play's lane; an answer for another track is ignored.
- **B7** When the server has no database or the fetch fails, then the old values stay and nothing throws.
- **B8** The library is the plays of the current tap (`deps.tap()`, the tap a play is logged with): `/library?tap=<tap>` is asked for it; when `on_stats` sees a new tap, the old library is dropped at once (`n` 0, so percentiles are NaN and the balance medians null) and the new one asked for; a reply for a tap no longer current is dropped. `library().tap` names the tap.

## Rules here
- FLOW-1: the page writes the log only through `post_json('/log')`; the file is the server's.

## Done when
- `npm run check:folder ui/playlog` passes.
