# Rhythm necklace: TODO (2026-12-04)

The necklace is not yet true to the music, and it knows few grooves. This list says what is wrong, how it was
found, and what to do, in order. Each step that changes what the engine computes gets a behaviour in
`dsp/engine/CONTRACT.md` (or `dsp/theory/CONTRACT.md`), a test, its line in PLAN.md, and a golden re-record by hand
(PROOF-6).

## What is wrong now

Found on a real track at 104 BPM in 4/4 (two recordings of the stream, `pw-record` as in `tools/probe.ts`) and on the
quick set (`npm run necklace:quick`, 55 % share with the steadying change in the tree).

- **It always names the nearest of 7 grooves, and cannot say "don't know".** The track plays one groove throughout:
  kick 1 · 2& · 4, snare 2 · 4. The necklace has no row for it.
  - Verse: shown as "half-time" with beat 1 a beat early. The ring names "breakbeat kick" and "E(2,8)" are the same
    mistake.
  - Chorus: shown as "four on the floor + backbeat". The snare fits at 0.96 and carries a kick that fits at 0.55,
    just over its 0.50 floor. Margin over the runner-up: 0.03 to 0.06.
- **Stricter floors only swap one wrong name for another.** With a kick floor of 0.65 the chorus becomes "half-time"
  with beat 1 a beat off. At 0.75 the quick set drops from 55 % to 49 %.
- **One missing row fixes the track.** In a scratch copy, a row with kick [0, 6, 12] and snare [4, 12] names both
  sections in both recordings the same, at the same beat 1, with a score of 0.88-0.96 and a margin of 0.06-0.20. The
  quick set stays at 55 %.
- **Beat 1 came from the drum templates alone.** A pattern that fits from two different starts was settled by
  whichever template won. Since 2026-12-11 the chord and bass note changes move it by whole beats (B20): on the 52 charted
  songs of [TRUTH-SET.md](TRUTH-SET.md) beat 1 was right in 60 % of the views (before 24 %, chance 25 %), and in 73 %
  once the bar could start only on a beat of the tempo (B27). Still open: the beat itself sits on the off-beat in
  11 % of the views (before 26 %), and no beat 1 can be right there.
- **The rings are frequency bands, not drums.**
  - The rock beat with drums alone reads as "four on the floor + backbeat". The snare leaks into the 40-150 Hz ring
    on 2 and 4: the flux is a dB ratio, so a small leak rises as much as a kick.
  - The high ring lights mostly on the snare's top. Quiet 8th and 16th hats fall under the lit threshold (0.55 of
    the loudest step).
- **Ring names try the kit rows first** (`theory_layer_name`): a kick on 1 · 2& · 4 is called "four on the floor"
  whenever that passes 0.62, though the tresillo fits it better.
- **The bar itself can be wrong.** At the start of the track the tempo locked at 216 (neither 104 nor 208) and the
  meter went to 3 for about 25 s. Known before: dembow locks at 152.
- **It had never been measured against real music.** Tempo, beat, meter and beat 1 now are, on 52 charted songs
  ([TRUTH-SET.md](TRUTH-SET.md), `npm run truth:score`); the drum steps and the groove name still are not (the charts
  are guitar and bass). What follows is the old note.
- **Before 2026-12-10:** The tuning is on 15 synthetic loops of 5 grooves. On real
  tracks only steadiness was measured, never whether it is right.

## 0. First
- [ ] Commit the steadying change that is in the tree (votes, 8 s memory, meter hold, B15) with its golden re-record.

## 1. Truth from real music (every later step is judged here)
- [ ] Record 20-40 clips of 30 s from a steady section, across the music actually played here.
- [ ] A labelling page: loop a clip with a click on the grid; set BPM, meter and the time of one downbeat; toggle the
  kick, snare and hat steps of the main groove. It saves a JSON label next to the clip. About a minute per clip.
- [ ] `npm run necklace:real`, like B10: per clip, tempo right (and its octave), meter right, beat 1 right, step F1
  per ring, the name right or honestly none, and the share of once-a-second views that are right.
- [ ] The clips stay out of git (other people's audio); the labels can go in.
- [ ] Maybe: the Groove MIDI Dataset or E-GMD (CC BY 4.0, real drummers, 18 styles) as a second source of drum
  steps. Drums only, no mix.

## 2. Labels that cannot be wrong (cheap)
- [ ] Label each ring by count: "kick 1 · 2& · 4", "snare 2 · 4", "hats 8ths", in place of E(k,n), shapes and kit
  names.
- [ ] Name a groove only when the kick and the snare each fit; otherwise show no name. Tune the floors on step 1.
- [ ] A ring's name: the best score of kit, shape and Euclid wins, not the kit rows first.
- [ ] Maybe: draw the fine ring (64 bins per bar, `NECK_SUB` = 4 per step) as a faint trace under the 16 beads, so
  swing, flams and triplets show where they fall.

## 3. More grooves, then styles
- [ ] Add the row for kick [0, 6, 12] and snare [4, 12] (measured above). Choose its name.
- [ ] Add rows for what the real set holds. Each new row gets loops in `tests/support/necklace_loops.ts` and a check
  that it takes no other groove's loops (a confusion table in `necklace:quick`).
- [ ] Candidates, each pattern checked against a source before it goes in: boom bap, trap and other half-time
  variants, drill, jersey club, UK garage 2-step, drum & bass, dubstep, house and disco (four on the floor with
  off-beat open hats), techno (four on the floor, no backbeat), dancehall and one drop, afrobeats, amapiano, baile
  funk, funk, motown, shuffle.
- [ ] A style tier: pattern + tempo range + swing + hat density (+ meter) gives a style, shown as a guess with its
  evidence: "trap? · half-time · 16th hats · 150". Tempo and swing are measured already; hat density comes from the
  high ring. A pattern alone cannot tell house from techno, or trap from dubstep.
- [ ] A triplet grid: 12 or 24 steps per 4/4 bar when the eighths swing (shuffle, 12/8, the afrobeat bell). Today 12
  steps means 3/4 only.

## 4. Inputs that lie
- [ ] The kick ring by power added, not by dB ratio, so a snare's leak cannot light it (the rock beat, drums alone).
- [ ] Split each onset by where its energy sits: mid and high together is a snare or clap, high alone is hats, low
  is the kick (and the kick's click in mid is not a snare).
- [ ] A lit threshold for the hats that does not hide quiet 8ths and 16ths behind the snare's top.
- [ ] Beat 1 from the chord changes as well as the drums.
- [ ] Tempo: the lock at the start of a track (216 for 104), the meter flip at the start, dembow at 152. Check
  whether the `COMMON_TEMPOS` bumps of the prior pull a raw 208 to 220 (the raw tempo read 220 on this track).
