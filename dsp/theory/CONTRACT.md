# CONTRACT: dsp/theory/

## Job
Name musical things from numbers: notes, keys, chords, roman numerals, progressions, modes and rhythm grooves.

## Owns
- `theory_names.ts` (notes, Camelot), `theory_chords.ts` (templates, roman numerals), `theory_progressions.ts` (named progressions, loops), `theory_modes.ts`, `theory_rhythm.ts` (Euclid)
- `theory_groove.ts` (`theory_name_groove`: the necklace's groove and layer names by template correlation) and `theory_groove_table.ts` (its tunables `GROOVE_TUNE` and its template rows)

## Publishes (others may use this, and only this)
- `theory_note_of(f, a4?) -> [name, cents]`; `theory_camelot(root, minor) -> string`
- `theory_best_chord(chroma, key?) -> t_chord_hit`: best of 10 templates by cosine similarity times weight
- `theory_roman_of(key_root, minor, root, q) -> t_roman`
- `theory_parse_roman(r) -> [offset, class]`; `theory_match_progression(tokens) -> t_prog | null`; `theory_find_loop(tokens) -> number`
- `theory_triad_class(q) -> string`: `M`, `m` or `d`, the triad a quality belongs to (old `qcls`)
- `theory_mode_of(profile, tonic, minor_key) -> t_mode`
- `theory_euclid(k, n) -> number[]`
- `theory_name_groove(bands, steps, prev?, stride = 1) -> t_name_result`: `bands` are the 3 x `steps` folded step energies (low, mid, high), un-normalised; `prev` is the last `t_name_result.state`; the downbeat is tried on every `stride`-th step only (4 when step 0 is known to be a beat). Gives `names` (per layer), `groove`, `rot` (the step that is the downbeat), `score`, `margin` and the new `state`
- tables `PROGRESSIONS`, `MODES`; types `t_name_state`, `t_name_result`. The tunables `GROOVE_TUNE` stay inside the folder

## Uses
- `shared/`: `NOTES`, types `t_quality t_chord_hit t_roman t_prog t_mode`
- `lib/`: `lib_clamp` if needed

## Behaviours (one test each, tests/dsp/theory/)
- **B1** When a clean triad on any root is given, then `theory_best_chord` names it and scores above 0.6.
- **B2** When a key is given and a chord has no match in it, then `theory_roman_of` marks it borrowed, secondary or chromatic as before.
- **B3** When tokens spell a named progression, in any rotation for loops, then `theory_match_progression` returns it; a near match is flagged `approx`.
- **B4** When a 2-4 chord cycle repeated twice is given, then `theory_find_loop` returns its length, else 0.
- **B5** When a profile has the colour note of a mode, then `theory_mode_of` names that mode with `conf` and `scale`.
- **B6** When `k > n` or `n < 1`, then `theory_euclid` returns the same answer the old `euclid` did (pinned).
- **B7** Every answer equals the old `dsp.ts` one for the seeded inputs of `tests/golden/theory.test.ts`.
- **B8** When the 5 grooves (four on the floor + backbeat, rock, breakbeat, dembow, half-time) are given at any rotation, uneven, with the kick click leaking into mid, with ghost notes or swung, then `theory_name_groove` names the groove and returns the rotation of its downbeat (at least 98 % of 165 cases).
- **B9** When a band is flat, random or empty, then no groove is named (at least 88 % of 60 negative controls), and a lone clave or tresillo with one stray hit is still named.
- **B10** When the bands are scaled or offset by any amount, then the answer is the same; a 0.5x-tempo rock bar still reads rock, a 12-step bar reads waltz (3/4).
- **B11** When `prev` holds a groove and rotation, then a symmetric accent does not move the rotation, and a real change of groove still wins.
- **B12** When two chords are the same notes (Esus2, Bsus4) or share all but one (E, C#m7), then `theory_best_chord`'s third argument, the bass note, ranks the chord on it first (`CHORD_TUNE.bass`, 1.15 times). The score a chord reports stays its own, and a chord over another of its notes (C over E) still reads as itself.
- **B13** When a root and its fifth stand alone, then the chord is the power chord: quality `5`, name `E5`, tones root and fifth (`CHORD_TUNE.power`). One note alone is no power chord: the weaker of the two has to reach a quarter of the stronger (`CHORD_TUNE.power_both`). Its numeral takes the class of the key's chord on its degree (`iii5` in a major key; major when that chord is diminished or the root is outside the key), and in progressions it stands for either triad, like a sus chord. A third at half the root's level still makes a triad.
- **B14** When `stride` is given, then the downbeat is tried on every `stride`-th step only. With 4 (step 0 is a beat, as in the engine's necklace) a groove placed a whole number of beats round reads as with 1, the same groove and rotation, and one placed an eighth round gets a rotation on a beat where 1 gives the eighth. With 1, the default, every answer is as before.

## Rules here
- Pure functions of their arguments; tables are `const` and never mutated.

## Done when
- `npm run check:folder dsp/theory` passes; `tests/golden/theory.test.ts` passes with `subject_theory.ts` pointed at the folder.
