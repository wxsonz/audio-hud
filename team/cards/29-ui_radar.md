# Card 29: ui/radar

model: haiku
wave: 2
depends on cards: 07 (ui/surface), 05 (ui/format) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/radar/**`
- `tests/ui/radar/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/radar/CONTRACT.md` (the job and the behaviours B1..) and `ui/radar/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Draw the 360 degree stereo radar: bands as arcs by direction and level, with a fading trail.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 1-9 `R_FLOOR R_CEIL`; 496-545 `rOf radarGeom drawRadarBg bandHz radarArc drawRadar`; 1447-1459 the `radar` readout; the radar part of `layout()` (417-418, 431)

## Publish
Fill the bodies of the stubs in `ui/radar/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `radar_create(deps) -> t_radar_ui`: `t_radar_ui` = `t_drawer` (id `radar`, speed `fast`) plus `resize()`
- `t_radar_ui.resize()`: size both canvases square to the main height and redraw the background rings and labels

## Proof
- none.
- Write the tests of `tests/ui/radar/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/radar/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/radar     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/radar/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/radar: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/radar` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
