# Card 11: dsp/transfer

model: haiku
wave: 2
depends on cards: 01 (dsp/fft) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `dsp/transfer/**`
- `tests/dsp/transfer/**`
- `tests/golden/subject_transfer.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `dsp/transfer/CONTRACT.md` (the job and the behaviours B1..) and `dsp/transfer/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Estimate the Easy Effects transfer curve (gain and coherence per band, and delay) from the stream before and the stream after it.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `dsp.ts` lines 1303-1383 `XF_BANDS` (now in shared), `class Transfer` -> `transfer.ts`: fields become the state type behind `t_transfer`; methods become `transfer_*` functions. The state type is yours to define (replace the stub's branded type).

## Publish
Fill the bodies of the stubs in `dsp/transfer/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `transfer_create() -> t_transfer`
- `transfer_push_a(x, pcm)`, `transfer_push_b(x, pcm)`: interleaved stereo of the pre-EE and post-EE streams
- `transfer_update(x) -> { h, coh, delayMs } | null`: `h` dB and `coh` 0..1 per `XF_BANDS` band; null until a lag is found
- type `t_transfer`

## Proof
- `tests/golden/transfer.test.ts` -> `tests/golden/subject_transfer.ts` imports `dsp/transfer/index.ts` (map `transfer_update` result as is).
- Write the tests of `tests/dsp/transfer/*.test.ts`: one per behaviour B1..B4, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/dsp/transfer/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder dsp/transfer     # typecheck, arch, tests, size, style for your folder
node --test "tests/dsp/transfer/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `dsp/transfer: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder dsp/transfer` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
