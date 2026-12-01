# Card 02: dsp/theory

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `dsp/theory/**`
- `tests/dsp/theory/**`
- `tests/golden/subject_theory.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `dsp/theory/CONTRACT.md` (the job and the behaviours B1..) and `dsp/theory/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Name musical things from numbers: notes, keys, chords, roman numerals, progressions, modes and rhythm patterns.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `dsp.ts` lines 46-55 `noteOf`, `camelot` -> `theory_names.ts`
- `dsp.ts` lines 1067-1105 `CHORD_T`, `bestChord` -> `theory_chords.ts`
- `dsp.ts` lines 1106-1139 `MAJ MIN TRI_* FUNC_* NUMS qcls diatonic romanOf` -> `theory_chords.ts`
- `dsp.ts` lines 1141-1221 `PROGRESSIONS parseRoman PROG_TOK ... matchProgression findLoop` -> `theory_progressions.ts`
- `dsp.ts` lines 1222-1245 `MODES modeOf` -> `theory_modes.ts`
- `dsp.ts` lines 1246-1299 `euclid jac rotJac SHAPES nameNecklace` -> `theory_rhythm.ts`
- Types `Quality ChordHit Roman Prog Mode NeckNames` already live in `shared/analysis.ts`: import them, do not redefine.

## Judgement notes
- `theory_note_of` and `theory_camelot` need `NOTES` from `shared/`; the old file exported it from dsp.ts, the new home is `shared/tables.ts`.
- Old `qcls` (dsp.ts line 1111) is used by the engine: it is already published above as `theory_triad_class`.

## Publish
Fill the bodies of the stubs in `dsp/theory/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `theory_note_of(f, a4?) -> [name, cents]`; `theory_camelot(root, minor) -> string`
- `theory_best_chord(chroma, key?) -> t_chord_hit`: best of 10 templates by cosine similarity times weight
- `theory_roman_of(key_root, minor, root, q) -> t_roman`
- `theory_parse_roman(r) -> [offset, class]`; `theory_match_progression(tokens) -> t_prog | null`; `theory_find_loop(tokens) -> number`
- `theory_triad_class(q) -> string`: `M`, `m` or `d`, the triad a quality belongs to (old `qcls`)
- `theory_mode_of(profile, tonic, minor_key) -> t_mode`
- `theory_euclid(k, n) -> number[]`; `theory_name_necklace(active, steps) -> t_neck_names`
- tables `PROGRESSIONS`, `MODES`

## Proof
- `tests/golden/theory.test.ts` -> change `tests/golden/subject_theory.ts` to re-export from `dsp/theory/index.ts` under the OLD names (`export { theory_note_of as noteOf, ... }`), so the golden test file itself stays untouched.
- Write the tests of `tests/dsp/theory/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/dsp/theory/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder dsp/theory     # typecheck, arch, tests, size, style for your folder
node --test "tests/dsp/theory/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `dsp/theory: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder dsp/theory` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
