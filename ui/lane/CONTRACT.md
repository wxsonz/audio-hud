# CONTRACT: ui/lane/

## Job
Draw the track lane (the whole song by position, with the last play as a ghost) and write the lane's text.

## Owns
- `lane.ts` (canvas, samples, ghost), `lane_text.ts` (title, numbers, right text), `lane_status.ts` (the status line: what is wrong, in words); the per-track lane arrays

## Publishes (others may use this, and only this)
- `lane_create(deps) -> t_lane_ui`: `t_lane_ui` = `t_drawer` (id `lane`, speed `slow`) plus the requests below
- `t_lane_ui.add_points(points: t_lane[])`: write them at the playing position (old `onLanes` lane half)
- `t_lane_ui.start_track(length_s)`: allocate `ceil(length / 0.5)` empty bins (600 s when unknown); drop the ghost
- `t_lane_ui.set_ghost(lane_json | null)`, `t_lane_ui.to_json() -> t_lane_json` (0.5 s bins, rounded to 0.1, NaN to null)
- `lane_text(input) -> { title, artist, nums_html, right_html, status }`: pure; what the lane shows. `nums_html` and `right_html` are parts, one `<span>` each, with no separator or space between them (ui/page puts the gaps and drops the last parts whole). `status` is `lane_status(...)` (words and level `bad`/`info`/`""`, for `#laneS`).
  `input = { stats: t_stats | null, tempo: t_tempo_view | null, stream: t_stream_state, player: t_player_view, view: t_view_view, update_html: string }`; `update_html` is the update link from ui/update (`""` when none).
  The page passes `feed.stats()`, `feed.tempo()`, `feed.stream_status()`; the chain comes from `player.chain()`.
  (Changed from the stub: `chain_line` and `listened_pos` are gone; `tempo` and `stream` came in.)
- `lane_create` also returns `draw(now_ms, dt_s)` and `readout(x)` (device px) as `t_drawer` requires; `set_ghost` takes the raw `t_lane_json` and resamples it to this track's bins.

## Uses
- `shared/ui_context.ts`: views
- `ui/format`: `format_*`
- `shared/`: types

## Behaviours (one test each, tests/ui/lane/)
- **B1** When points arrive while playing, then each lands in the 0.5 s bin of `position - (n - 1 - i) * 0.1`; points under -70 LUFS and bins outside the track are skipped.
- **B2** When the ghost has a value where the track has none, then it is drawn at alpha 0.22; played bins at 0.8, unplayed at 0.45; the playhead is a 2 px accent line.
- **B3** Height is `clamp((m + 40) / 35, 0.05, 1)` of the lane; colour is the lo/mid/hi mix of `theme.rgb` weighted by `10^((band - top) / 12)` with mids +4 dB and highs +12 dB.
- **B4** `lane_text` gives the title and ` — artist`; the numbers as parts, one `<span>` each: `I`, `TP`, `LRA`, `PLR`, then BPM (with `→ double` when it feels 2x) and key when heard, each after a dim `·`, then `clips n` in red when any; and the right side as parts: `mm:ss/mm:ss`, the tap word (`pre-EE`, `post-EE`, `only a+b`, `all − a, b`) with the compensation, PAUSED, `+other apps`, and in nerd mode with CHAIN hidden `EE <state>` and `q<quantum> xruns n` (before: one text with spaces and `·` in it, which the page cut with "…" inside a number).
- **B5** `readout(x, y)`: `mm:ss · M … LUFS · low/mid/high … dB` (`(last play)` for the ghost), `not heard yet`, or the empty-lane text.
- **B6** `to_json` equals the old `laneJson` for the same bins.
- **B7** `lane_empty`: the line is on when nothing plays and the capture is silent (level null or at most -70 dB) or not live; it is off while Playing, and while sound above -70 dB comes in. Its second line is `listening to: what plays before Easy Effects` (`what you hear` on the heard tap, the sink description after ` · ` when known, `the apps you picked` for an app source).
- **B8** `lane_status`: when the stream is `reconnecting`, `no audio: capture stopped, retrying…` (bad); when the chain's sink has an empty name, `no audio device` (bad); when no player is on the bus while sound is heard and the sources are all audio, `player not found: showing all audio` (info); when Playing with only-apps and none of them is an uncorked stream in the chain, `picked app not playing: nothing measured` (info); else empty. Pure: it reads only its input.
- **B9** `lane_text` puts the update link (`update_html`) first on the right side, a part of its own before the time, and returns the status line in `status`.

## Rules here
- Reads the player and stats through views; writes only its own arrays (FLOW-1).

## Done when
- `npm run check:folder ui/lane` passes.
