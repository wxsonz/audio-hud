# The truth set

Real songs with the exact time of every bar and beat, and the bass alone, to score what the engine says about tempo,
beat, meter, the bar's beat 1, the bass note and the chord root. The audio and the charts are other people's work:
they stay outside git (SHAPE-7). The tools rebuild everything from a folder of charts.

## The ledger: what each shown value is checked against
A value is true when it has been scored against something that is not the engine itself, the score is written
down, and what is still wrong is named. "Reference" rows are tests on signals whose answer is known from the maths
or a standard (`tests/dsp/engine/reference_*.test.ts`, `tests/dsp/transfer/reference_transfer.test.ts`; they run in
`npm test`). "Charts" rows are the scores of this file's truth set (`npm run truth:score`, `truth:bass`).

| Module | Value | Source of truth | Reads |
|---|---|---|---|
| Loudness | M, S, I | BS.1770 (997 Hz one channel: -3.01), EBU Tech 3341 cases 1-5, the K curve at 50 Hz-10 kHz | within 0.02 LU (tolerance 0.1) |
| Loudness | Mmax, Smax | 200 ms and 1.5 s bursts against the 400 ms and 3 s windows | within 0.01 LU |
| Loudness | true peak, sample peak | sines at fs/4, fs/6, fs/8 with a known phase (true peak = sample peak / sin(phase)) | within 0.3 dB (tolerance +0.2 / -0.4) |
| Loudness | overs, clips, hits | the share of a sine past the threshold | within 12 of 28767 |
| Dynamics | LRA and its edges | EBU Tech 3342 cases 1-3 | 10.0, 5.0, 20.0 (tolerance 1) |
| Dynamics | PLR, PSR, DR | a sine and a square wave | within 0.01 dB |
| Dynamics | crest | a sine (3.01 dB), a square (0), a sine in one channel only (3.01) | right; **was 6.02 for one channel**, fixed 2026-12-11 |
| Stereo | corr, side, monoLoss, lr | L = R, L = -R, independent noise, a pan of 0.5 | within 0.01 (noise: within its spread) |
| Stereo | widthBands, lowSide | mono below 400 Hz, independent above 600 Hz | [0, 0, 0.50, 0.50], 0 |
| Stereo | radar place | a panned sine | exact |
| Stereo | radar level (`lev`) | none: a peak-hold meter with no outside definition | not measured |
| Tone | centroid, rolloff, flatness | sines; white noise cut at 8 kHz; white noise and a sine | within 0.001 Hz, 7 Hz of 7600, 0.001 |
| Tone | slope | white, pink and brown noise (0, -3.01, -6.02 dB per octave) | within 0.03; **was 0.08 off for 10 s after a start**, fixed 2026-12-11 |
| Tone | cutoff, steep | pink noise cut at 12 kHz | the right row |
| Balance | the 8 bands | pink (all 0) and white noise (the density summed over the rows) | within 0.2 dB |
| Spectrogram | row and level | sines on bin centres, 59 Hz to 16 kHz, -20 dBFS; white noise | the right row, within 0.02 dB |
| Spectrogram | resolution | two sines 4 bins and 1 bin apart in each tier | resolved, not resolved, as the window predicts |
| Spectrogram | time of an event | an impulse | the column whose window is centred on it; the three tiers are 8, 19 and 104 ms late, so a hit is drawn slanted over about 96 ms. Since 2026-12-12 a setting ("bands aligned in time", off at the start) holds the two shorter tiers back 8 and 9 columns: the hit is then in one column, give or take one, about 100 ms after it (engine B4) |
| Chain | transfer curve, delay, coherence | a gain, a delay, a one-pole low-pass, a peak filter, unrelated noise | within 0.06 dB, 0 samples, coherence 1 or near 0 |
| Rhythm | tempo, the whole BPM | charts | right tempo 83 % of views, half of it 13.8 % (the songs of 200 BPM and over: the tempo prior is centred on 140 BPM, so above 198 the half wins on equal evidence; the tile shows the double beside it; the owner's call, 2026-12-12: the half stays); of the right ones the chart's BPM in 99 % (66 % before). On the 23 drum recordings (mostly 110 BPM): right 77 %, half 14 % (the two of 214 and 222 BPM). A prior centred on 160 BPM reads the songs right in 88 % and the recordings in 60 to 65 % (their double), so it stays at 140 |
| Rhythm | beat | charts; the annotated beats of 23 drum recordings | within 40 ms 89 % (69 % at c6b396a); on the off-beat 11 %. The recordings, within 50 ms: drums alone 94 % (76 %), with the band 81 % (69 %) |
| Rhythm | meter | charts; a waltz between bars of 4 on synthetic drums | 98 % (76 % at c6b396a); a run of 3-beat bars is read as 3 in 74 % of its views once it is 4 s old, and 1.1 % of the 4-beat views read 3 (24 % at c6b396a) |
| Rhythm | beat 1 | charts; the annotated bars of 23 drum recordings | 74 % (24 % at c6b396a). The recordings with their band 60 % (40 %); drums alone 47.5 % of the views shown, 36 % of all (51 % and 33 % at c6b396a, which showed a necklace less often; on the 1391 views both show, 49.5 % against 51.3 %: see Not solved) |
| Rhythm | the necklace's lit steps | the drum hits annotated in 23 recordings; synthetic loops (`npm run necklace:quick`) | F1 at the best rotation 71 % on drums alone, 66 % with the band (69 % and 62 % at c6b396a); kick 79 / 65 %, snare 63 / 60 %, hat 71 / 74 % (**the hats lit 3.7 steps where 6.5 are played**, now 5.0, fixed 2026-12-12). Synthetic loops 65 % |
| Rhythm | the groove's name | synthetic loops only: no recording here has its groove named | not measured on music |
| Rhythm | swing | a beat with a quieter hit at 50 to 72 % of the way to the next, 100 and 126 BPM | within 1 point; **read 50 for 58 % and 39 for 62 %**, fixed 2026-12-11 |
| Rhythm | onset rate, onset peak | bursts of noise 1 to 10 a second, out of silence and over a noise floor | the rate, within one count; **read 1.5 for 1 a second**, fixed 2026-12-11 |
| Harmony | bass note | the isolated bass stem of 39 charted songs; a bass that stops under a held chord | 89.0 % (75.8 % at c6b396a); **stayed shown after it stopped**, gone within 1.5 s since 2026-12-12 |
| Harmony | chord root | the note the bass stem holds (a stand-in) | 72.1 % (53.6 % at c6b396a) |
| Harmony | tuning, the A4 it implies | a chord 0, 10, 20, 40, 49, -15 and -30 cents from 440 Hz | within 0.7 cents, 0.2 Hz |
| Harmony | chord quality, key, mode | synthetic tones only: no labels in this set | not measured on music |
| Harmony | a chord where there are no notes | white, pink and brown noise; the 52 songs (a chord must stay) | none on noise, **was named all the time**, fixed 2026-12-11; hidden in a song only in its last second. Drums alone (23 recordings): a chord shows in 22 % of the views (**81 %** before 2026-12-12), with their band in 92 % (92 %) |

## What it is made from
DTX charts of a rhythm game's guitar / bass songs: each song is a backing track, one small sound file per played
note, and a chart that gives the tempo, every tempo change, the length of every bar and the time of every note. The
chart is the game's own timing, so the bars and beats are exact.

- `tools/truth_dtx.ts` reads a chart (pure: text in, bars, beats, tempos and sound chips out).
- `tools/truth_build.ts` renders each song as the game plays it (backing track plus every chip at its time; a guitar
  or bass note stops when the next one starts) and writes `mix.f32` (48 kHz stereo), `bass.f32` (the bass chips alone)
  when the chart has a bass part, and `labels.json`.
- `tools/truth_score.ts` runs the engine over each `mix.f32` and compares a view every 0.5 s (from 10 s on) with the
  labels.
- `tools/truth_bass.ts` reads the pitch of each `bass.f32` by a method the engine does not use (YIN's difference
  function on the stem alone) and compares the engine's bass note and chord root on the mix with it.

```
npm run truth:build -- <folder of charts> <set folder>    # about 13 min for 52 songs, 4 GB
npm run truth:score -- <set folder>                       # about 1 min
npm run truth:bass -- <set folder>                        # about 1 min
```
None is part of `npm test` (PROOF-9: they read real music from outside the repo). Nothing is played: the tools read
and write files.

### The drum recordings (since 2026-12-12)
The charts have no drums alone, so a second set stands beside them: MDB Drums (Southall, Wu, Lerch, Hockman, ISMIR
2017), 23 pieces of 13 to 124 s from MedleyDB, each as the drums alone and as the full mix, with every beat and its
place in the bar annotated by hand, and every drum hit. All are in 4; 20 are near 110 BPM, one at 146, two over 210.
The licence is CC BY-NC-SA 4.0: it is fetched into the cache and stays out of the repo.
```
git clone --filter=blob:none --sparse --depth 1 https://github.com/CarlSouthall/MDBDrums.git <folder>/repo
git -C <folder>/repo sparse-checkout set "MDB Drums/annotations" "MDB Drums/audio/drum_only" "MDB Drums/audio/full_mix"
# each wav of the two audio folders, by name: ffmpeg -i <name>.wav -f f32le -ac 2 -ar 48000 <folder>/pcm/<name>.f32
npm run truth:drums -- <folder>                           # about half a minute
```
`tools/truth_drums.ts` runs the engine over both kinds and compares a view every 0.5 s (from 8 s on) with the
annotated beats and bars; it counts the views that show a chord or name a key; and it compares the necklace's lit
steps with the annotated hits (kick, snare, hats and cymbals) of the last 8 s, folded on the annotated bar.

## What is counted
- **tempo**: the locked BPM within 2 % of the chart's tempo at that moment; a wrong one is named by its ratio (half,
  double, 2:3, ...). Among the right ones: the whole BPM is the chart's, rounded, and the period's error in percent.
- **beat**: among the views with the right tempo, the engine's beat within 40 ms of a chart beat; "off-beat" when it
  is within 40 ms of the middle between two beats. A view in a bar that is not a whole number of beats, or in the bar
  after one, is not counted here or in beat 1.
- **meter**: 3 or 4, among the views with the right tempo whose chart bar has 3 or 4 beats. The bars of 3 are also
  counted alone, and again where the run of 3-beat bars is 4 s old or older (3 bars at 135 BPM): 45 of the 154
  views in a bar of 3 are in a single such bar among bars of 4, or in the first 2 s of a run, where no meter can be
  known yet.
- **beat 1**: among the views with the right tempo in a 4-beat bar where a necklace shows, its bar start within a
  quarter beat of the chart's.
- **bass note**: among the frames (every 4 hops) where the stem sounds and its pitch is clear, the engine's note has
  the stem's name.
- **chord root**: among the frames where the stem holds one note for 8 frames (0.34 s) and a chord is named, the
  chord's root is that note. This is a stand-in: the bass mostly plays the root, not always.

## Measured, 52 songs, 12494 views; 39 songs with a bass stem (2026-12-11)
| | c6b396a | 29e4ccb | now |
|---|---|---|---|
| tempo right (within 2 %) | 82.9 % | 82.9 % | 83.3 % |
| tempo at half | 13.8 % | 13.8 % | 13.8 % |
| the whole BPM is the chart's (tempo right) | 66 % | 66 % | 99 % |
| period error, median / 90th percentile | 0.00 / 0.71 % | 0.00 / 0.71 % | 0.00 / 0.05 % |
| beat within 40 ms (tempo right) | 69 % | 81 % | 89 % |
| beat on the off-beat | 26 % | 18 % | 11 % |
| median beat error | 18.3 ms late | 0.8 ms | 1.8 ms |
| tempo and beat both right, of all views | 56 % | 66 % | 73 % |
| meter | 76 % | 98 % | 98 % |
| bars of 3 read as 3 (154 views) | 79 % | 6 % | 35 % |
| the same once the run of 3-beat bars is 4 s old (73 views) | 100 % | 14 % | 74 % |
| bars of 4 read as 3 (9955 views) | 2422 (24 %) | 86 (0.9 %) | 114 (1.1 %) |
| a meter of 3 shown is a bar of 3 | 5 % | 10 % | 32 % |
| beat 1 (necklace shown) | 24 % | 60 % | 74 % |
| beat 1, of all views | 14 % | 47 % | 58 % |
| bass note | 75.8 % | 89.0 % | 89.0 % |
| bass note a fifth up | 11.4 % | 2.3 % | 2.3 % |
| chord root is the held bass note | 53.6 % | 71.8 % | 72.1 % |

c6b396a is the engine before any of this; 29e4ccb has B17-B25 (the first round); "now" adds the exact period, the
beat memory that starts with what was heard and lasts 120 s, the bar that starts on a beat, and the beat placed from
the onsets around it (which cost beat 1 half a point here and made the swing true). All three columns are
from the same scorer. Since 2026-12-11 it also counts the whole BPM and the period, and it leaves out of the beat and
beat 1 the 171 views in or just after a bar that is not a whole number of beats (3.5, 4.75: the chart's beat moves by
a part of a beat there, and there is no steady beat to be right about), so the first two columns differ by a point
from the ones first written here. Each change has a behaviour and a test in `dsp/engine/CONTRACT.md` and
`dsp/theory/CONTRACT.md`.

### Measured, 23 drum recordings, 2209 views of each kind (2026-12-12)
| | drums alone: c6b396a | now | with the band: c6b396a | now |
|---|---|---|---|---|
| tempo right (within 4 %) | 77.0 % | 77.0 % | 77.7 % | 77.5 % |
| tempo at half | 14.0 % | 14.0 % | 14.5 % | 14.5 % |
| beat within 50 ms (tempo right) | 75.9 % | 93.8 % | 69.0 % | 81.2 % |
| beat on the off-beat | 12.1 % | 0.4 % | 17.1 % | 14.0 % |
| meter is 4 | 76.3 % | 97.5 % | 76.6 % | 98.9 % |
| beat 1 (tempo right, necklace of 16 shown) | 51.4 % of 1397 | 47.5 % of 1675 | 39.6 % of 1379 | 59.8 % of 1701 |
| beat 1, of all views | 32.5 % | 36.0 % | 24.7 % | 46.0 % |
| beat 1, on the views both engines show (1391, 1374) | 51.3 % | 49.5 % | 39.4 % | 57.2 % |
| a chord shows | 80.4 % | 22.0 % | 92.3 % | 92.0 % |
| a key is named | 99.8 % | 36.2 % | 100 % | 100 % |
| lit steps, F1 at the best rotation | 69 % of 1256 | 71 % of 1532 | 62 % of 1240 | 66 % of 1561 |
| the same as shown (beat 1 has to be right too) | 65 % | 62 % | 53 % | 57 % |
| kick / snare / hat layer | 82 / 66 / 60 % | 79 / 63 / 71 % | 67 / 59 / 60 % | 65 / 60 / 74 % |

A step counts as played when a hit falls on it in at least half of the bars of the last 8 s. The lit steps are read
from 12 s on, in the views with the right tempo and a necklace of 16. The c6b396a column counts fewer views: that
engine showed a 16-step necklace less often.

Before B37 the necklace's beat 1 on drums alone was right in 39 % of the shown views, on beat 3 in 34 % (38 % at
c6b396a) and on beat 2 or 4 in 21 % (5 %): the bass note kept its last value between two hits, so every kick and
snare read as a held bass note that changes. See Not solved for what is left.

### What the second round found
- **The lock is a whole BPM read from whole-frame lags.** At 186 BPM the nearest lags of the 93.75 Hz onset
  function are 187.5 and 181.5 BPM, so the lock sat on a neighbour (185 for 186, 180 for 178, 165 for 166) in a third
  of the views, and the beats of the last 4 s, laid out at that period, sat 30 to 50 ms off. A comb at the exact
  period over the same 8 s reads the tempo to 0.02 % (median; measured offline on the cached onset functions before
  it was built).
- **The beat's memory started empty and was short.** With 30 s remembered and the chart's own beats, the on-beat is
  the louder place in 89 % of the views; with 120 s, 92 %. The engine reached 81 %, not 89: its fold began at the
  lock with nothing in it, the first off-beat burst flipped it, and in many songs the off-beat is then the louder
  place for 30 to 40 s while the opening had made the beat plain. Starting the fold with the 8 s already heard and
  remembering 120 s brought 10 songs from 50-65 % to 100 %.
- **The meter read the whole 8 s.** A run of 3-beat bars (11 to 15 s in these songs) had to fill the ring before it
  showed, and then 3 s of agreement: 14 % of the views of runs 4 s old or older were read as 3 after the first
  round. Read over the last 9 and 14 beats, both agreeing, with 2.5 s of agreement for a 3: 74 %, and fewer
  4-beat bars called 3 than with the whole ring and the same wait (114 views against 151).
- **The bar could start on the tempo's off-beat.** The namer tried the bar start on all 16 steps; in 22 % of the
  views whose beat was right the necklace's bar began half a beat away from it. The two readings are shown on the
  same tile and contradicted each other. Tried on the beats only, beat 1 went from 62 % to 74 %.
- **The beat was read from the off-beat.** The beat shown was the strongest place of the last 4 s, taken as the
  beat or, when it sat in the other half, as "the off-beat minus half a period". A swung off-beat is not half a
  period after the beat: with the quieter hit at 54 to 62 % the beat sat up to an eighth of a beat late, and the
  swing, measured from that beat, read 48 to 51. The charts could not show this (their songs are straight); bursts
  of noise at known times did (`tests/dsp/engine/reference_rhythm.test.ts`). The beat is now placed from the onsets
  within an eighth of a period of the remembered beat.
- **A hit out of silence was two onsets.** The onset value is cut at a ceiling, a hit out of silence reaches it in
  two frames running, and both counted as the local maximum: 1 burst a second read 1.5, 2 read 2.75.

## What the charts say about the cues
Measured with throwaway scripts on the chart's own beats (features cached per song, so no song was decoded twice).

- **Beat or off-beat.** Share of views where the remembered on-beat energy beats the off-beat's:

  | remembered | squared flux | kick band | snare band | hat band | chord change |
  |---|---|---|---|---|---|
  | 2 s | 76 % | 64 % | 69 % | 66 % | 68 % |
  | 20 s | 87 % | 72 % | 87 % | 75 % | 76 % |
  | 40 s | 90 % | 73 % | 89 % | 78 % | 75 % |

  Weighted sums of the cues reach 91.6 % at best and do not hold when the weights are tuned on one half of the songs
  and tested on the other. In 4 songs the squared flux points at the off-beat all through (their names are in the
  cache's `studies/NOTES.md`, not here); the kick band is right in all 4 and wrong in others.
- **Beat 1** (38 songs in plain 4/4, 20 s remembered, share of views whose strongest beat is beat 1; chance 25 %):
  chord change over 4 chroma frames each side 53 %, over 16 frames 74 %, over 32 frames 77 %; bass note change over 8
  frames 76 %; level step over 1 s 56 %; kick band 40 %; snare band 26 %; all onsets 20 %. Chords over 16 frames with
  the bass over 8: 83 %; adding the drums 85 %.
- **Meter.** Only 4 songs hold a bar of 3 for 8 s or more (190 windows), in runs of 9 to 13 s, so the set says how
  often a bar of 4 is called 3, and little about finding a 3. On the 8 s windows at the true tempo, the old test
  (3 against 4 beats, 1.3 times) calls 7.9 % of the bars of 4 a 3; 3 and 6 against 2 and 4 beats, 1.7 %. The waltzes
  of the tests (`tests/dsp/engine/beat.test.ts`) are what shows that a steady 3 is found.

## Tried and not kept (each measured on the set)
- **Beat phase from the drum bands.** The kick band alone puts the beat within 40 ms in 36 % of the views, kick plus
  snare 48 %, the full-band flux 69 %.
- **Holding the 4 s beat** until another has 1.15 to 1.5 times its score: 68-70 %. **8 s of onsets at the fractional
  tempo:** 65-69 %.
- **A fold that keeps to the clock** (its content moved whenever the beat was followed): 70-72 %; a period 0.3 % off
  smears it over a fifth of a beat in 30 s. The fold is kept relative to the followed beat.
- **Kick energy added to the beat 1 choice:** 37-42 %, under the harmony alone.
- **Kick and snare in opposite halves of the beat as a sign of half tempo:** no contrast in these mixes (guitars fill
  both bands).
- **Averaging the meter's autocorrelations over 20 s:** no better than 8 s; the old statistic was the problem.
- **More cues for beat or off-beat** (second round, on the chart's own beats, 120 s remembered). The squared flux
  alone is right in 92.3 % of the views. Each of the kick band, snare band, hat band, chord change (over 4 and 8
  chroma frames) and bass note change is right less often alone (68-88 %), and no sum or vote of them does better
  than 89.7 %: each fixes some songs and breaks others. "The flux decides unless its two places are within 1.22 of
  each other, then the kick band does" reads 96.1 % on all songs but 92.4 % when tuned on half of them and tested on
  the other, and 91.9 % leaving one song out: it mends the 4 songs below and breaks 2 others.
- **Beats alternate, off-beats are alike** (third round, on the chart's own beats, 120 s remembered): a kick and a
  snare take turns on the beats, so one beat differs from the next more than from the one after; between the beats
  the hats are all alike. Alone it is right in 60 % of the views (all bands), 57 % (kick and snare), 88 % (how much
  the snare band differs from beat to beat); the squared flux alone in 94.5 %. Deciding where the flux's two places
  are close: up to 96.8 % when tuned on all songs, 92.3 to 94.5 % leaving one song out. It mends two of the six
  off-beat songs and breaks up to four others.
- **"Low on the beat, high off it"** (the kick band's ratio minus the hat band's): 45.5 %, worse than a coin.
- **A beat memory longer than 120 s:** 240 s the same, 600 s half a point more; 120 s still follows a song that
  moves its beat.
- **Hiding the chord where there are no notes by the chroma itself**, by how much of it stands above its median: the
  share is 0.04 on pink noise, 0.06 on white noise, 0.06-0.09 on drums alone and 0.04-0.18 on the songs (median per
  song), so the densest songs are as flat as pink noise. By the share of the spectrum in peaks that last 3 frames:
  0.47 on white noise, 0.46-0.52 on the songs. Neither can hide the one without hiding the other. What does: the
  flatness of the fine spectrum inside half-octave bands (engine B32).
- **The tempo prior centred higher** (third round, both sets). At 160 BPM the songs read right in 88.1 % of the
  views (83.3 %: four songs of 178 to 200 BPM leave the half, one of 100 goes to its double); the 23 recordings,
  mostly 110 BPM, in 60 to 65 % (77 %: they go to 220). At 150: recordings 65 %. At 180 and 200 the songs lose too.
  Half or double is not in the onsets' periodicity; the prior only says which the listener's music is likelier to be.
- **Telling drums from music by how still the spectrum holds** (third round, on the drum recordings). The share of
  the amplitude that lasts three windows (the least of three spectra over their mean): steady noise reads 0.58, as
  much as a song; hiding half the drum views hides 3 % of the recordings with their band (a third of the swing
  piece). The share in bins whose level varies under 15 to 35 % over 3 or 4 windows: 66 % of the drum views for 27 %
  of the band's (staccato chords are as short as drum hits). The chord's own score: 0.69 on drums in the middle,
  0.78 on songs, the two spread over each other. What does: whether the peaks share a grid of 12 notes (engine B34).
- **The grid of the peaks from stronger peaks only, by power, over 3 s, or up to 1 kHz only:** each hides fewer drum
  views for the same song views than the tuning's own mean (peaks from a thousandth of the strongest, by amplitude,
  6 s, to 2 kHz).
- **The harmony may move beat 1 by half a bar only** (it cannot put it on the snare's beat): drums alone 47 %, but
  the songs 53 % (73 %) and the recordings with their band 58 % (64 %): on music most of its moves are by one beat.
  Only when a groove is named: 43 %, 59 %, 59 %. **A move by one beat only when that beat clearly out-scores the one
  half a bar from it** (1.1 to 1.6 times): drums alone 40 to 43 %, songs 72 to 66 %.
- **A stricter grid for the harmony's say on beat 1 than for the chord** (0.06 to 0.10 against 0.04): drums alone
  40 to 42 %, the songs 73 to 72 %. One more number for one or two points; not kept.
- **Which of the two changes of harmony misleads on drums** (found after the three above): the chord change alone
  leaves drums alone at the pattern's own 45 % (it rarely passes its floor there) and reads the songs in 60 %; the
  bass note change alone reads the songs in 73 % and drums alone in 38 %. So the bass cue carries the songs and
  misleads on drums, and the cause was the bass note held through silence (engine B37). A bass note not held
  through any gap: drums alone 43 %, with the band 59 %; through 1, 2, 3, 5 frames: 45, 48, 45, 42 % and 61, 60, 60,
  62 %. The bass floor at 0.14: drums alone 52.5 %, the songs 71 %.

## Worse than at c6b396a
Everything the two scorers count that is lower now than before this work. All else in the two tables is equal or
better.

| what | c6b396a | now | why |
|---|---|---|---|
| bars of 3 read as 3 (songs, 154 views) | 79 % | 35 % | the old engine called 3 in 24 % of the 4-beat views too; a 3 it showed was right in 5 % of its views, now in 32 %. See below |
| the same once the run is 4 s old (73 views) | 100 % | 74 % | the meter waits for 9 beats of evidence (B33) |
| beat 1, drums alone, of the views shown | 51.4 % of 1397 | 47.5 % of 1675 | within what 23 recordings can tell (-3.5 points, 95 % range -28 to +19); of all views 32.5 % became 36.0 %. See below |
| lit steps as shown, drums alone | 65 % | 62 % | it needs beat 1 right; at the best rotation 69 % became 71 % |
| kick layer's lit steps, drums alone / with the band | 82 / 67 % | 79 / 65 % | counted on 22 % more views: the ones the old engine showed no necklace on |
| snare layer's lit steps, drums alone | 66 % | 63 % | the same |
| tempo right, recordings with the band | 77.7 % | 77.5 % | 4 views of 2209 |

## Not solved
- **Half tempo, 13.8 %.** All of it is the 8 songs of 200 BPM and over (two are over the engine's 260 BPM limit) and
  one of 178. At the chart's tempo and at half of it the engine's evidence is within 5 % at 200 BPM; half is also how
  most people tap these. A prior that prefers the fast reading would double slower songs. A question of convention;
  the owner's call on 2026-12-12: the half stays, with the double shown beside it.
- **The beat on the off-beat, 11 %.** Nearly all of it is 4 songs (their names are in the cache's `studies/NOTES.md`)
  whose onsets are a little stronger between the beats for the whole song (on / off 0.8 to 0.98), while their kick
  band and chord changes sit on the beat; and the songs whose bars change length. In two other songs it is the other
  way round: the kick band and the chord changes sit on the chart's off-beat and the onsets on its beat. What the engine hears does not settle these six; the oracle of the cue it uses is 92 %.
- **Beat 1, 74 %.** It cannot be right where the beat is not (11 %), and on the chart's own beats the two cues of
  harmony reach 83 %: 0.89 x 0.83 is what is measured.
- **A song that moves its beat by half** (a bar of 3.5 beats) keeps the old beat for up to two minutes: the long
  memory that steadies every other song. 5 of the 52 songs have such bars.
- **Bars of 3 are read as 3 less often than at c6b396a** (35 % of their views against 79 %; 74 % against 100 % once
  the run is 4 s old). That engine did not find them: it read 3 in 24 % of all views of 4-beat bars too, a steady
  synthetic waltz at 120 and at 160 BPM as 4 from end to end, and a rock beat at 136 BPM as 3. When it showed a 3 the
  bar was one of 3 in 5 % of the views; now in 32 %. The meter now reads the last 9 and 14 beats and waits 2.5 s
  (engine B33); a run is called from about 5 s in. Settings that call it sooner call more 4-beat bars a 3: 81 % with
  181 views, 90 % with 250, 100 % with 350 or more. 45 of the 154 views are a single bar of 3 among 4s or the first
  2 s of a run, where nothing has been heard to know it by, so 79 % of all of them cannot be reached by hearing.
- **Beat 1 on drums alone** is right in 47.5 % of the views that show a necklace on the 23 drum recordings (36 % of
  all views). At c6b396a it was 51 % of fewer shown views (33 % of all: that engine read 3 beats to the bar in a
  quarter of these views and showed no 16-step necklace there); on the 1391 views both show, 49.5 % against 51.3 %.
  What is left is mostly beat 1 against beat 3 (32 % of the shown views; on beat 2 or 4 15 %, 21 % before B37): a
  kit that plays a backbeat says the same from either, each recording falls on one side, and 23 recordings are 23
  coin tosses (the drums' pattern alone: 44 % on beat 1, 46 % on beat 3). Drawing the 23 recordings again with
  replacement 20000 times, "now minus c6b396a" per shown view is -3.5 points with a 95 % range of -28 to +19, and of
  all views +3.8 (-12 to +20): this set cannot tell the two engines apart on drums alone. With the band it can:
  +21.5 (+0.5 to +41). With either cue of the harmony taken out the drums alone read 45 and 47 %: no cue is left
  that misleads there more than it helps.
- **Beat 1 on the recordings with their band** went from 64 % to 60 % with B37 (40 % at c6b396a), while the 52 songs
  went from 73 % to 74 %. Three recordings lost views of beat 1 (two to the snare's beat, one to beat 3; there the
  share on beat 2 or 4 went from 9 % to 13 %): their bass is soft, a frame of it often does not count as a note, and
  the bass cue is weaker for it. Holding the note through 5 frames gives them 62 % and takes drums alone to 42 %.
- **A chord still shows on drums alone in 22 % of the views** (81 % before B34, 37 % before its second line), and a key is
  named in 36 % (79 % before the key's own line). The kits that still show one ring near a note and their kick reads as a bass
  that holds; per recording the share goes from 1 % to 98 %. A line that hides more of them hides songs: at 0.05
  the worst song loses 15 % of its chords (4 % at 0.04); with B34's second line the worst loses 5 %. A drum break inside a song
  takes about 12 s to read as drums (the tuning's mean is 6 s long), so a short break keeps its chord.
- **A chord over its third reads as the bass note's chord** (E over G♯ reads G♯m, with or without the bass rule): the
  bass's own harmonics fill that chord's notes in the chroma.
- **The spectrogram's three tiers show one event at three times** (8, 19 and 104 ms after it) unless "bands
  aligned in time" is on (the owner's call on 2026-12-12: a setting, off at the start). Then the whole column is
  about 100 ms after the sound; the lows cannot be shown sooner than their window allows.

## Not covered
The charts are guitar and bass, so there are no drum steps, chord names or keys: the necklace's lit steps and groove
names are measured on synthetic loops only (`npm run necklace:quick`; the necklace's lit steps since 2026-12-12 on
the drum recordings too), and the chord's quality, the key and the mode on
nothing but synthetic tones. That a power chord reads as major without its own template, and a minor chord with a
quiet third too, is shown on synthetic tones (`tests/dsp/engine/bass.test.ts`), not counted on songs.
