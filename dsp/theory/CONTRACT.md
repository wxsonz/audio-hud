# CONTRACT: dsp/theory/

## Job
Name musical things from numbers: notes, keys, chords, roman numerals, progressions, modes and rhythm patterns.

## Owns
- `theory_names.ts` (notes, Camelot), `theory_chords.ts` (templates, roman numerals), `theory_progressions.ts` (named progressions, loops), `theory_modes.ts`, `theory_rhythm.ts` (Euclid, necklace names)

## Publishes (others may use this, and only this)
- `theory_note_of(f, a4?) -> [name, cents]`; `theory_camelot(root, minor) -> string`
- `theory_best_chord(chroma, key?) -> t_chord_hit`: best of 10 templates by cosine similarity times weight
- `theory_roman_of(key_root, minor, root, q) -> t_roman`
- `theory_parse_roman(r) -> [offset, class]`; `theory_match_progression(tokens) -> t_prog | null`; `theory_find_loop(tokens) -> number`
- `theory_triad_class(q) -> string`: `M`, `m` or `d`, the triad a quality belongs to (old `qcls`)
- `theory_mode_of(profile, tonic, minor_key) -> t_mode`
- `theory_euclid(k, n) -> number[]`; `theory_name_necklace(active, steps) -> t_neck_names`
- tables `PROGRESSIONS`, `MODES`

## Uses
- `shared/`: `NOTES`, types `t_quality t_chord_hit t_roman t_prog t_mode t_neck_names`
- `lib/`: `lib_clamp` if needed

## Behaviours (one test each, tests/dsp/theory/)
- **B1** When a clean triad on any root is given, then `theory_best_chord` names it and scores above 0.6.
- **B2** When a key is given and a chord has no match in it, then `theory_roman_of` marks it borrowed, secondary or chromatic as before.
- **B3** When tokens spell a named progression, in any rotation for loops, then `theory_match_progression` returns it; a near match is flagged `approx`.
- **B4** When a 2-4 chord cycle repeated twice is given, then `theory_find_loop` returns its length, else 0.
- **B5** When a profile has the colour note of a mode, then `theory_mode_of` names that mode with `conf` and `scale`.
- **B6** When `k > n` or `n < 1`, then `theory_euclid` returns the same answer the old `euclid` did (pinned).
- **B7** Every answer equals the old `dsp.ts` one for the seeded inputs of `tests/golden/theory.test.ts`.

## Rules here
- Pure functions of their arguments; tables are `const` and never mutated.

## Done when
- `npm run check:folder dsp/theory` passes; `tests/golden/theory.test.ts` passes with `subject_theory.ts` pointed at the folder.
