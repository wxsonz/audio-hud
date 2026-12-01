# Card 01: dsp/fft

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `dsp/fft/**`
- `tests/dsp/fft/**`
- `tests/golden/subject_fft.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `dsp/fft/CONTRACT.md` (the job and the behaviours B1..) and `dsp/fft/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Turn blocks of stereo samples into power spectra, and map FFT bins onto the log-frequency rows of a spectrogram column.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `dsp.ts` lines 31-33 `rowEdge`, `rowFreq`, `rowOfFreq` -> `fft_rows.ts`
- `dsp.ts` lines 57-137 `class FFT` (fields `n half rev cosT sinT win re im pL pR pM pS pSum`, methods `analyse`, `transform`, `inverse`) -> `fft.ts` as `t_fft` + functions
- `dsp.ts` lines 138-160 `class RowMap` -> `fft_rows.ts` as `fft_row_map_create`
- `dsp.ts` lines 1053-1058 `rowsIn` -> `fft_rows.ts` as `fft_rows_in`

## Publish
Fill the bodies of the stubs in `dsp/fft/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `fft_create(n) -> t_fft`: a radix-2 transform of size n (power of 2) with its Hann window
- `fft_analyse(f, ring, end, mask)`: window the last n samples of the two rings `ring.l`, `ring.r` (L real, R imaginary), transform, fill `pL pR pM pS pSum` (sum-calibrated: a full-scale sine reads 0 dB)
- `fft_transform(f)`, `fft_inverse(f, re, im)`: in-place forward / inverse on `f.re`, `f.im` (the caller fills them first: they are the input door)
- `fft_row_map_create(n) -> t_row_map`: for each of `ROWS` rows the weighted bins that feed it at size n
- `fft_row_edge(r)`, `fft_row_freq(r)`, `fft_row_of_freq(f)`: row edge Hz, row centre Hz, fractional row of a frequency
- `fft_rows_in(f0, f1) -> number[]`: the rows whose centre is in [f0, f1)

## Proof
- `tests/golden/fft.test.ts` -> change `tests/golden/subject_fft.ts` to import from `dsp/fft/index.ts` (map `rowEdge` to `fft_row_edge` etc.)
- Write the tests of `tests/dsp/fft/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/dsp/fft/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder dsp/fft     # typecheck, arch, tests, size, style for your folder
node --test "tests/dsp/fft/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `dsp/fft: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder dsp/fft` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
