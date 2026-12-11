# CONTRACT: ui/audio_clock/

## Job
Run the engine on the audio clock inside a Web Worker: pump the PCM streams in, post results out, and stay silent when nothing differs.

## Owns
- `audio_clock.ts` (the pump and the output ticks), `worker_entry.ts` (the only file that touches `self`)

## Publishes (others may use this, and only this)
- `clock_create(deps) -> t_clock`: `deps = { post, fetch_pcm, now_ms, sleep_ms, every }`; `t_clock.handle(msg: t_to_worker)`
- `worker_entry.ts` (not imported by anyone): `self.onmessage` calls `clock.handle`; the page starts it with `new Worker("/ui/audio_clock/worker_entry.ts", { type: "module" })`

## Uses
- `dsp/engine`, `dsp/transfer`
- `shared/`: `t_to_worker t_from_worker`

## Behaviours (one test each, tests/ui/audio_clock/)
- **B1** When `start` arrives, then `/pcm?<q>` is fetched; the headers `x-tap x-sink x-sink-desc` become a `status` message with state `live`; the body is cut into whole 8-byte frames (a partial frame is carried to the next read).
- **B2** When the stream ends or fails, then `status` says `reconnecting` and it retries after 1 s while still wanted; a newer `start` replaces the older pump, and an older pump that connects after it posts no status.
- **B3** When PCM arrives, then the engine gets it unless `pause` is on; `gain` sets the volume compensation; `reset` resets the engine(s).
- **B4** When the engine has columns, then `cols` is posted (transferred) at most every 16 ms, with `first_hop`; `radar` and `odf` with it; `stats` + `lane` every 100 ms; `tempo` and `ee` every 500 ms.
- **B5** When `heard` is on, then a second stream `tap=heard` feeds a spectrum-less engine and a transfer estimator, and `ee` is posted; when off, `status` `heard` is `off` and the second pump stops.
- **B6** When the engine is silent (`engine_is_silent`) and `stats`, `radar`, `tempo` equal what was posted last, then nothing is posted and no timer is armed: the first sound re-arms them within one chunk (decision 007).
- **B7** The posted values equal the old worker's for the same chunks: the schedule of `tests/golden/engine_run.ts` (every 100 ms: cols, radar, odf, lane, stats, tempo) is what the engine goldens already pin.
- **B8** When `smooth` arrives with a name of `TONE_SMOOTH`, then the engine takes that row's time constants (`engine_set_smooth`); a name not in the table is the first row (`fast`). Before any `smooth`, the engine has its own `SMOOTH_DEFAULT`.
- **B9** When `align` arrives on, then the track engine shows the spectrogram's tiers at one moment (`engine_set_align`): a click's mids and highs are drawn about 90 ms later and its lows do not move; off, or before any `align`, they are as the engine makes them. The heard engine has no spectrogram and is not told.

## Rules here
- Only `worker_entry.ts` may use `self`; everything else takes its world as `deps` so tests run under Node. `deps.every(ms, fn)` returns a cancel function: the clock never calls `setInterval` itself.
- PLAN.md rule 3: DSP is clocked by audio (the hop), never by frames; the output ticks only decide when results are posted.

## Done when
- `npm run check:folder ui/audio_clock` passes.
