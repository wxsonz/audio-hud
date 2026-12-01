# Card 05: ui/format

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `ui/format/**`
- `tests/ui/format/**`
- `tests/golden/subject_ui_format.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/format/CONTRACT.md` (the job and the behaviours B1..) and `ui/format/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Turn numbers into the text and the words the screen shows.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 20-26 `fmt sgn pad esc hz mmss` (`pdb` and `ease` are in `lib/`; `pad` is unused by the old code: keep it, it is pinned)
- `hud.ts` lines 1038-1039 `short`, `ck`
- `hud.ts` lines 940-945 `feels2x` (reads the global `tempo`: it now takes it as an argument)
- `hud.ts` lines 947-957 `word plrWord tempoWord brightWord textureWord widthWord`

## Publish
Fill the bodies of the stubs in `ui/format/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `format_num(v, d?) -> string` (old `fmt`: one decimal, "–" for NaN, infinities and below -200), `format_signed(v, d?)` (old `sgn`), `format_pad(s, n)`, `format_escape(s)` (old `esc`), `format_hz(f)` (old `hz`), `format_mmss(s)`
- `format_key_short(k)` (old `short`: "C major" to "C maj"), `format_key_chord(k)` (old `ck`: "F# minor" to "F#m")
- `format_word_plr(v)`, `format_word_tempo(bpm)`, `format_word_bright(hz)`, `format_word_texture(flatness)`, `format_word_width(side)`
- `format_feels_2x(tempo) -> number`: the double-time tempo when its vote is at least 0.75, else NaN (old `feels2x`)

## Proof
- `tests/golden/ui_format.test.ts` -> `tests/golden/subject_ui_format.ts` imports `ui/format/index.ts`; map each old name (`fmt` to `format_num`, ...). Do not touch the test or `data/ui_format.json`, `data/ui_words.json`.
- Write the tests of `tests/ui/format/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/format/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/format     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/format/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `ui/format: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/format` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
