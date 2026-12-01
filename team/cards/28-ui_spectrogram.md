# Card 28: ui/spectrogram

model: haiku
wave: 2
depends on cards: 05 (ui/format), 07 (ui/surface), 02 (dsp/theory) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/spectrogram/**`
- `tests/ui/spectrogram/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/spectrogram/CONTRACT.md` (the job and the behaviours B1..) and `ui/spectrogram/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Draw the spectrogram: keep the history of dB columns and paint it as a scrolling heatmap with its frequency axis.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 6-9 `COL_S HCOLS SPEC_FLOOR SPEC_RANGE`; 173-176 `hDb hDx hDy hHead pending yLo yHi yTilt`; 256-265 `addCols`; 419-430 the spec part of `layout()`; 437-493 `paintCols redrawSpec drawSpecNew drawSpecAxis`; 1438-1446 the `spec` readout

## Publish
Fill the bodies of the stubs in `ui/spectrogram/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `spectrogram_create(deps) -> t_spectrogram`: `t_spectrogram` = `t_drawer` (id `spec`, speed `fast`) plus the requests below
- `t_spectrogram.add_columns(cols: t_cols)`: append to the ring, count them as pending
- `t_spectrogram.add_gap(n)`: append `n` silent columns (-300 dB); used when `first_hop` jumps; at most `HCOLS`
- `t_spectrogram.resize()`: rebuild the row tables for the canvas size and repaint everything; `redraw()`: repaint (palette, gain or tilt changed); `draw_axis()`

## Proof
- none; test paint with `fake_canvas`/`fake_ctx` and `createImageData` faked by a small object.
- Write the tests of `tests/ui/spectrogram/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/spectrogram/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/spectrogram     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/spectrogram/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/spectrogram: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/spectrogram` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
