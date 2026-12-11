# The truth set

Real songs with the exact time of every bar and beat, and the bass alone, to score what the engine says about tempo,
beat, meter, the bar's beat 1, the bass note and the chord root. The audio and the charts are other people's work:
they stay outside git (SHAPE-7). The tools rebuild everything from a folder of charts.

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

## What is counted
- **tempo**: the locked BPM within 2 % of the chart's tempo at that moment; a wrong one is named by its ratio (half,
  double, 2:3, ...).
- **beat**: among the views with the right tempo, the engine's beat within 40 ms of a chart beat; "off-beat" when it
  is within 40 ms of the middle between two beats.
- **meter**: 3 or 4, among the views with the right tempo whose chart bar has 3 or 4 beats.
- **beat 1**: among the views with the right tempo in a 4-beat bar where a necklace shows, its bar start within a
  quarter beat of the chart's.
- **bass note**: among the frames (every 4 hops) where the stem sounds and its pitch is clear, the engine's note has
  the stem's name.
- **chord root**: among the frames where the stem holds one note for 8 frames (0.34 s) and a chord is named, the
  chord's root is that note. This is a stand-in: the bass mostly plays the root, not always.

## Measured, 52 songs, 12494 views; 39 songs with a bass stem (2026-12-11)
| | before | now |
|---|---|---|
| tempo right | 82.9 % | 82.9 % |
| tempo at half | 13.8 % | 13.8 % |
| beat within 40 ms (tempo right) | 68 % | 80 % |
| beat on the off-beat | 26 % | 18 % |
| beat elsewhere | 5 % | 2 % |
| median beat error | 18.3 ms late | 0.8 ms |
| tempo and beat both right, of all views | 57 % | 66 % |
| meter | 76 % | 98 % |
| bars of 4 called 3 | 2422 views | 86 views |
| beat 1 (necklace shown) | 24 % | 60 % |
| beat 1, of all views | 14 % | 47 % |
| bass note | 75.8 % | 89.0 % |
| bass note a fifth up | 11.4 % | 2.3 % |
| chord root is the held bass note | 53.6 % | 71.8 % |

"Before" is commit c6b396a. Each row's change has a behaviour and a test in `dsp/engine/CONTRACT.md` (B20-B25) and
`dsp/theory/CONTRACT.md` (B12, B13).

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

## Not solved
- **Half tempo, 13.8 %.** All of it is the 8 songs of 200 BPM and over (two are over the engine's 260 BPM limit) and
  one of 178. At the chart's tempo and at half of it the engine's evidence is within 5 % at 200 BPM; half is also how
  most people tap these. A prior that prefers the fast reading would double slower songs.
- **The beat on the off-beat, 18 %.** About 11 points are the 4 songs above, where the onsets are stronger between the
  beats for the whole song.
- **Beat 1, 60 %.** It cannot be right where the beat is not (20 %), and on the chart's own beats the two cues reach
  83 %.
- **Beat 1 on drums alone.** The two changes of harmony count only above a floor (`DOWN_TUNE.floor`). The floor
  silences them on 3 of the 5 drums-only loops of `tests/support`; the sparse ones (half-time) pass it, and their
  beat 1 can move. No measure tried tells drums from a dense mix: the chroma of these rock songs is flatter than a
  drum kit's.

## Found on the way, not fixed
- **A chord is named on drums alone** (92-100 % of the time on the drums-only loops, score 0.74-0.81): the chord
  score is a contrast within the chroma and says nothing about whether there are notes at all.
- **A chord over its third reads as the bass note's chord** (E over G♯ reads G♯m, with or without the bass rule): the
  bass's own harmonics fill that chord's notes in the chroma.
- **The meter follows a change of bar length only after about 15 s**, so the short runs of 3-beat bars in these songs
  (9 to 13 s) are read as 4.

## Not covered
The charts are guitar and bass, so there are no drum steps, chord names or keys: the necklace's lit steps and groove
names are measured on synthetic loops only (`npm run necklace:quick`), and the chord's quality, the key and the mode on
nothing but synthetic tones. That a power chord reads as major without its own template, and a minor chord with a
quiet third too, is shown on synthetic tones (`tests/dsp/engine/bass.test.ts`), not counted on songs.
