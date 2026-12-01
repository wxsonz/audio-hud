# Card 07: ui/surface

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `ui/surface/**`
- `tests/ui/surface/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/surface/CONTRACT.md` (the job and the behaviours B1..) and `ui/surface/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Own the device-pixel facts of the page: the pixel ratio, the font, canvas sizing and the small drawing helpers every tile shares.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 398-403 `fitCanvas`; 404 `logRow`; 406 `font`; 568-572 `tag`; 689-697 `fX`, `freqTicks`; the `dpr`/`lastDpr` logic inside `layout()` (409-413)

## Publish
Fill the bodies of the stubs in `ui/surface/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `surface_create(deps) -> t_surface`: `deps = { device_pixel_ratio, theme }`; `t_surface` = `t_surface_view` plus `update()`
- `t_surface.update() -> boolean`: re-read the ratio; true when it changed
- `t_surface.dpr()`, `font(px)`, `fit(canvas)`, `tag(ctx, label)`, `freq_ticks(ctx, w, h)`, `freq_x(f, w)`, `log_row(f, h)` as in `t_surface_view`

## Proof
- none; test with `tests/support/ui_fakes.ts` (`fake_ctx` records calls).
- Write the tests of `tests/ui/surface/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/surface/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/surface     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/surface/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/surface: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/surface` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
