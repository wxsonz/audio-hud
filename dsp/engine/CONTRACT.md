# CONTRACT: dsp/engine/

## Job
Analyse stereo PCM on the audio clock and publish per-hop columns, per-block lane points and per-track stats.

## Owns
- `engine_state.ts`: the `t_engine` state (every field of the old `Engine`) and `engine_create`
- `engine_loudness.ts`: per-sample meters, 100 ms blocks, I, LRA, DR, true peak (old `push`, `block`, `drBlock`, `integrated`, `loudnessRange`, `dynamicRange`, `kw`)
- `engine_spectrum.ts`: per hop spectra, columns, radar, features, balance, width (old `hop`, `silentHop`, `tierRows`, `radar`, `features`)
- `engine_rhythm.ts`: onset function, tempo votes, swing, meter and its tunables `METER_TUNE` (old `onsetFrame`, `odfWindow`, `tempoScores`, `updateTempo`, `rhythmExtras`)
- `engine_beat.ts`: the beat grid and its tunables `BEAT_TUNE` (old `updateBeat`, plus the half-minute fold that says where in the period the beat is)
- `engine_downbeat.ts`: the bar's beat 1 by the harmony and its tunables `DOWN_TUNE` (the chord and bass note changes folded onto the necklace's ring)
- `engine_necklace.ts`: the rhythm necklace and its tunables `NECK_TUNE` (old `neck*`, redesigned: drum bands, common-floor flux, peak-picked fold, phase grid; the naming is `theory_name_groove`)
- `engine_harmony.ts`: chroma, tuning, bass (`BASS_TUNE`), the changes of harmony, chord steps, key, progression and mode (old `pitch`, `retune`, `tune`, `chordStep`, `bestKey`, `theory`, `slow`)
- `engine_view.ts`: the outputs (old `snapshot`, `theoryView`, `takeCols`, `takeOdf`, `takeLanes`, `tempoView`)

## Publishes (others may use this, and only this)
- `engine_create({ spectral? }) -> t_engine`; `engine_push(e, pcm)`; `engine_set_gain_db(e, db)`; `engine_set_smooth(e, { lt_s, bal_s, feat_s })` (the time constants of the long-term spectrum, the balance bands and centroid / rolloff / flatness; 0 is no average; `SMOOTH_DEFAULT` is 4, 1.5, 0.3 s); `engine_reset(e)` (new track scope)
- `engine_snapshot(e) -> t_stats`; `engine_tempo_view(e) -> t_tempo_view`
- `engine_take_cols(e) -> t_cols | null` (now with `first_hop`); `engine_take_odf(e)`; `engine_take_lanes(e)`
- `engine_radar(e) -> t_radar` (copies); `engine_long_term_db(e) -> Float32Array` (what the worker posts as `lt`)
- `engine_hops(e)`, `engine_loudness_range(e)`, `engine_is_silent(e)` (true after 1 s of digital silence: the gate in the old `hop`)
- `LOUD_VALUES_MAX` (36000: one hour of 100 ms values), `DR_BLOCKS_MAX` (1200: one hour of 3 s blocks): the loudness window
- type `t_engine` (opaque to callers), type `t_engine_smooth`, `SMOOTH_DEFAULT`

## Uses
- `dsp/fft`
- `dsp/theory`
- `shared/` (constants, tables, `analysis.ts` types)
- `lib/`

## Behaviours (one test each, tests/dsp/engine/)
- **B1** When the 11 scenarios of `tests/golden/engine.test.ts` are run, then every per-chunk output equals the golden byte for byte, except `stats.neck`, which changed on purpose with the necklace redesign and again with its steadying (2026-12-03: votes for the shown groove and downbeat, 8 s memory; the golden is re-recorded by the human).
- **B2** When EBU Tech 3341 cases 1-5 and Tech 3342 cases 1-4 are fed, then M, S, I and LRA are within the tolerances of the old unit tests (move them to `tests/dsp/engine/`).
- **B3** When a spectral engine is silent for more than 1 s, then `engine_is_silent` is true, columns read -300 dB, and no FFT runs.
- **B4** When `engine_take_cols` is called, then `first_hop` is the engine hop index of the first column returned, and a jump means columns were dropped or skipped.
- **B5** When `engine_reset` is called, then I, LRA, maxima, DR, key, tempo votes and chord history start over, and the spectral state (columns, radar) does not.
- **B6** When `engine_set_gain_db` moves by more than 0.5 dB, then peaks and overs restart (the old rule).
- **B7** When nobody drains columns for 512 hops, then the oldest half is dropped, not the newest.
- **B8** When drums play under chords, bass and a melody, then the necklace's three layers are the kick (40-150 Hz), the snare crack (150 Hz-5 kHz) and the hats (5-16 kHz): the lit steps match the truth steps (F1 at least 0.7 for a breakbeat on a dense mix) and step 0 is the downbeat.
- **B9** When the same loop plays on, then its groove name holds in every once-a-second view of the last 12 s (the phase grid: fractional tempo, the stored pattern moves with the beat anchor, a new period keeps the bar phase, 8 s memory).
- **B10** When the quick set of 15 labelled loops (`tests/support/necklace_loops.ts`) is played, then the groove is named right in at least 52 % of the once-a-second views of the last 12 s (measured 55 %; before the votes 54 %; the old necklace 8 %) and the mean step F1 is at least 57 % (measured 60 %; before 57 %; old 51 %). The downbeat is right in 80 %: every scene but the 3 dembow ones, which the tempo tracker locks at 152 BPM, where any downbeat is chance. Run by `npm run necklace:quick`, not by `npm test` (about 45 s of compute).
- **B11** When the tempo is unlocked, or the track is reset, then `neck` is null until a tempo locks again, and the ring and the name start over.
- **B12** When 3 s of quiet end a song, then the tempo votes, the onset function and its onset times start over, so the next song's `onsetRate` is a fresh engine's for the same audio, give or take one onset in its 4 s window.
- **B13** I, LRA and DR are measured over at most the last hour: the momentary and short-term values and the DR blocks hold at most `LOUD_VALUES_MAX` and `DR_BLOCKS_MAX`, dropping the oldest (FLOW-3). A track under an hour is measured whole, as before.
- **B14** `engine_snapshot` writes nothing: the necklace is named once per 100 ms block of audio, so an engine asked for a snapshot after every block and one asked once give the same snapshot.
- **B15** When a loop with an accented beat 3, ghost snares and a kick click plays on under a mix, then the shown downbeat holds: the bar start of every once-a-second view of the last 12 s is within 1.5 steps of the first one's. The namer's answer (groove, downbeat) only votes; votes fade over 1.5 s and the shown answer changes when another has 1.5 times its votes. The downbeat is kept in bins of the ring and moves with it. The meter changes only after its guess held 3 s, since a change restarts the ring.

- **B16** When `engine_set_smooth` gives shorter time constants, then the long-term spectrum and the balance bands follow a change in the music sooner (a bass tone that stops fades from them faster); with 0 they keep nothing of the past (after the tone stops, they and centroid and rolloff read what the same audio without the tone reads). The default is `SMOOTH_DEFAULT`, the analysis the goldens pin; `engine_reset` keeps the setting.
- **B17** A width band's side share is the ratio of its smoothed side power to its smoothed mid plus side power (1 s), so it is the side share of the band's energy: a loud mono part outweighs a quiet anti-phase part (before 2026-12-10 it was the mean of each hop's ratio, and a quiet hop counted as much as a loud one).
- **B18** Centroid, rolloff and flatness are read from the 2048 spectrum smoothed by `feat_s`, not smoothed themselves: a loud hop weighs more than a quiet one. With `feat_s` 0 they are the latest hop's, as before.
- **B19** The balance bars are each band's level against the median band (before 2026-12-10 the mean of the eight): an empty band moves only its own bar. Pink noise with no sub reads 0 from 250 Hz up; against the mean it read +3.4 dB.
- **B20** When the drums read the same from beat 1 and from beat 3, then beat 1 is the beat the chords change on. Two changes of harmony are folded onto the bar ring with 20 s of memory: the chord change (1 - cosine of the 16 chroma frames before and after a moment) and the bass note change (the note held over 8 frames differs from the one before). A beat's score is the sum of its shares of the two; the namer's beat 1 moves by whole beats to the best beat when that has 1.15 times the namer's own (`DOWN_TUNE`). A change counts only while its mean is above a floor, so drums alone keep the namer's beat 1. On the 52 charted songs of `docs/TRUTH-SET.md` beat 1 is right in 60 % of the views where a necklace shows over the right tempo (before: 24 %, chance 25 %).
- **B21** When another place of the beat is the louder for a few seconds, or as loud all along (a break on the off-beat, hats swung to two thirds), then the beat stays where the onsets of the last half minute are strongest. The squared onset function is folded onto one beat in 24 bins (`BEAT_TUNE`, 30 s of memory) relative to the followed beat; the beat moves to another place when that holds 1.05 times the energy; the last 4 s still place the beat to the frame when they agree with it or sit half a period away. On the charted songs the beat is within 40 ms in 80 % of the views (before 68 %), on the off-beat in 18 % (26 %), elsewhere in 2 % (5 %).
- **B22** A beat and a bar start are reported at the moment of the sound: `ONSET_BACK` (2 hops, the centre of the 2048 window) before the end of the frame whose flux peaked. On the charted songs the median error is 0.8 ms (before: 18.3 ms late); kicks over a noise bed read within 14 ms (before 21 ms late). A hit in silence peaks a frame sooner and now reads about 10 ms early (before: 10 ms late).
- **B23** The meter is 3 when the autocorrelations at 3 and 6 beats together are 1.3 times those at 2 and 4, added over the onset function and the kick band's (`METER_TUNE`); each lag is the better of the two whole lags around it. A waltz reads 3, also with hats on every beat; a bar of 4 with a dotted pulse reads 4. On the charted songs the meter is right in 98 % of the views (before 76 %: bars of 4 were called 3 in 2422 views, now 86). Runs of 3-beat bars shorter than about 15 s are not followed (8 s of onsets, 3 s of hold).
- **B24** The bass note is the note of 31-123 Hz whose first 8 harmonics together are strongest (`BASS_TUNE`), and `bassHz` is where its strongest harmonic peaks, over the harmonic's number. A low note whose third harmonic is the loudest, under kicks, reads as itself (before: as its fifth). Against the isolated bass stems of 39 charted songs the note name is right in 89.0 % of the frames (before 75.8 %). It needs energy under 250 Hz: a lone tone above that names no bass.
- **B25** The chord is ranked with the bass note held over the last 8 chroma frames (`theory_best_chord`'s `bass`), and a root with its fifth and no third reads as the power chord (theory B12, B13). Where the stems hold a bass note the chord's root is that note in 71.8 % of the frames (before 53.6 %).

## Rules here
- Pure (SHAPE-5): no clock, no console, no `performance`. State lives in `t_engine` only; no module-level `let`.
- Field names of `t_engine`, `t_stats`, and every `t_stats` key keep their old spelling (decision 004); identifiers of functions and local variables are snake_case.
- The hot loop in `engine_push` stays one loop (CODE-2: do not split it for length).

## Done when
- `npm run check:folder dsp/engine` passes; `tests/golden/engine.test.ts` passes with `subject_engine.ts` pointed at the folder (the adapter drops `first_hop` so the old golden stays valid).
