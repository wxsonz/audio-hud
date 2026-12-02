# CONTRACT: dsp/engine/

## Job
Analyse stereo PCM on the audio clock and publish per-hop columns, per-block lane points and per-track stats.

## Owns
- `engine_state.ts`: the `t_engine` state (every field of the old `Engine`) and `engine_create`
- `engine_loudness.ts`: per-sample meters, 100 ms blocks, I, LRA, DR, true peak (old `push`, `block`, `drBlock`, `integrated`, `loudnessRange`, `dynamicRange`, `kw`)
- `engine_spectrum.ts`: per hop spectra, columns, radar, features, balance, width (old `hop`, `silentHop`, `tierRows`, `radar`, `features`)
- `engine_rhythm.ts`: onset function, tempo votes, beat, swing, meter (old `onsetFrame`, `odfWindow`, `tempoScores`, `updateTempo`, `updateBeat`, `rhythmExtras`)
- `engine_necklace.ts`: the rhythm necklace and its tunables `NECK_TUNE` (old `neck*`, redesigned: drum bands, common-floor flux, peak-picked fold, phase grid; the naming is `theory_name_groove`)
- `engine_harmony.ts`: chroma, tuning, bass, chord steps, key, progression and mode (old `pitch`, `retune`, `tune`, `chordStep`, `bestKey`, `theory`, `slow`)
- `engine_view.ts`: the outputs (old `snapshot`, `theoryView`, `takeCols`, `takeOdf`, `takeLanes`, `tempoView`)

## Publishes (others may use this, and only this)
- `engine_create({ spectral? }) -> t_engine`; `engine_push(e, pcm)`; `engine_set_gain_db(e, db)`; `engine_reset(e)` (new track scope)
- `engine_snapshot(e) -> t_stats`; `engine_tempo_view(e) -> t_tempo_view`
- `engine_take_cols(e) -> t_cols | null` (now with `first_hop`); `engine_take_odf(e)`; `engine_take_lanes(e)`
- `engine_radar(e) -> t_radar` (copies); `engine_long_term_db(e) -> Float32Array` (what the worker posts as `lt`)
- `engine_hops(e)`, `engine_loudness_range(e)`, `engine_is_silent(e)` (true after 1 s of digital silence: the gate in the old `hop`)
- `LOUD_VALUES_MAX` (36000: one hour of 100 ms values), `DR_BLOCKS_MAX` (1200: one hour of 3 s blocks): the loudness window
- type `t_engine` (opaque to callers)

## Uses
- `dsp/fft`
- `dsp/theory`
- `shared/` (constants, tables, `analysis.ts` types)
- `lib/`

## Behaviours (one test each, tests/dsp/engine/)
- **B1** When the 11 scenarios of `tests/golden/engine.test.ts` are run, then every per-chunk output equals the golden byte for byte, except `stats.neck`, which changed on purpose with the necklace redesign (the golden is re-recorded by the human).
- **B2** When EBU Tech 3341 cases 1-5 and Tech 3342 cases 1-4 are fed, then M, S, I and LRA are within the tolerances of the old unit tests (move them to `tests/dsp/engine/`).
- **B3** When a spectral engine is silent for more than 1 s, then `engine_is_silent` is true, columns read -300 dB, and no FFT runs.
- **B4** When `engine_take_cols` is called, then `first_hop` is the engine hop index of the first column returned, and a jump means columns were dropped or skipped.
- **B5** When `engine_reset` is called, then I, LRA, maxima, DR, key, tempo votes and chord history start over, and the spectral state (columns, radar) does not.
- **B6** When `engine_set_gain_db` moves by more than 0.5 dB, then peaks and overs restart (the old rule).
- **B7** When nobody drains columns for 512 hops, then the oldest half is dropped, not the newest.
- **B8** When drums play under chords, bass and a melody, then the necklace's three layers are the kick (40-150 Hz), the snare crack (150 Hz-5 kHz) and the hats (5-16 kHz): the lit steps match the truth steps (F1 at least 0.7 for a breakbeat on a dense mix) and step 0 is the downbeat.
- **B9** When the same loop plays on, then its groove name holds in every once-a-second view of the last 12 s (the phase grid: fractional tempo, the stored pattern moves with the beat anchor, a new period keeps the bar phase, 4 s memory).
- **B10** When the quick set of 15 labelled loops (`tests/support/necklace_loops.ts`) is played, then the groove is named right in at least 50 % of the once-a-second views of the last 12 s (measured 54 %; the old necklace 8 %) and the mean step F1 is at least 54 % (measured 57 %; old 51 %). Run by `npm run necklace:quick`, not by `npm test` (about 30 s of compute).
- **B11** When the tempo is unlocked, or the track is reset, then `neck` is null until a tempo locks again, and the ring and the name start over.
- **B12** When 3 s of quiet end a song, then the tempo votes, the onset function and its onset times start over, so the next song's `onsetRate` is a fresh engine's for the same audio, give or take one onset in its 4 s window.
- **B13** I, LRA and DR are measured over at most the last hour: the momentary and short-term values and the DR blocks hold at most `LOUD_VALUES_MAX` and `DR_BLOCKS_MAX`, dropping the oldest (FLOW-3). A track under an hour is measured whole, as before.
- **B14** `engine_snapshot` writes nothing: the necklace is named once per 100 ms block of audio, so an engine asked for a snapshot after every block and one asked once give the same snapshot.

## Rules here
- Pure (SHAPE-5): no clock, no console, no `performance`. State lives in `t_engine` only; no module-level `let`.
- Field names of `t_engine`, `t_stats`, and every `t_stats` key keep their old spelling (decision 004); identifiers of functions and local variables are snake_case.
- The hot loop in `engine_push` stays one loop (CODE-2: do not split it for length).

## Done when
- `npm run check:folder dsp/engine` passes; `tests/golden/engine.test.ts` passes with `subject_engine.ts` pointed at the folder (the adapter drops `first_hop` so the old golden stays valid).
