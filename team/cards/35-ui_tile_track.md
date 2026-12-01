# Card 35: ui/tile_track

model: haiku
wave: 2
depends on cards: 05 (ui/format), 07 (ui/surface) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/tile_track/**`
- `tests/ui/tile_track/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/tile_track/CONTRACT.md` (the job and the behaviours B1..) and `ui/tile_track/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Show the current track against your own play log: a six-axis radar of percentiles.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 833-881 `Axis axes pct axisT trackGeom drawTrack` (`pct` is `library.percentile`; `accMean` is `library.mean`); 1013-1015 the `setTile`; 1101-1109 `AXIS_U faceTrack`; 1537-1544 the readout

## Publish
Fill the bodies of the stubs in `ui/tile_track/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `tile_track_create(deps_for) -> t_tile[]`: one `t_tile` per id (`track`); `deps_for(id)` gives that tile's `t_tile_deps` (canvas, context and the read-only views)
- each `t_tile` has `draw(now_ms, dt_s)`, `view(stats)` (header word, numbers line, warn/alert level), `cells(stats)` (the numeric face, priority 0-3) and `readout(x, y)` (hover text)

## Proof
- none of its own. Build `fake_tile_deps` from `tests/support/ui_fakes.ts`, give `feed.stats` a stats object from a golden file, and compare `cells` and `readout` with the strings the old code produces (read them off the old functions' source; compute two or three by hand and put them in the test).
- Write the tests of `tests/ui/tile_track/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/tile_track/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/tile_track     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/tile_track/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/tile_track: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/tile_track` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
