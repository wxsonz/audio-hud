# Card 27: ui/lane

model: haiku
wave: 2
depends on cards: 05 (ui/format), 07 (ui/surface) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/lane/**`
- `tests/ui/lane/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/lane/CONTRACT.md` (the job and the behaviours B1..) and `ui/lane/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Draw the track lane (the whole song by position, with the last play as a ghost) and write the lane's text.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 186-189 `laneN laneM laneLo laneMid laneHi ghost`; 358-361 `laneJson`; 385-395 `onLanes` (lane half); 914-938 `drawLane`; 966-984 the lane part of `updateText`; 1460-1468 the `lane` readout
- `LANE_RES` = 0.5 (line 11).

## Judgement notes
- `lane_text_input` is a first draft: you may reshape the type if the old code needs other inputs, but keep it pure and say so in the contract.

## Publish
Fill the bodies of the stubs in `ui/lane/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `lane_create(deps) -> t_lane_ui`: `t_lane_ui` = `t_drawer` (id `lane`, speed `slow`) plus the requests below
- `t_lane_ui.add_points(points: t_lane[])`: write them at the playing position (old `onLanes` lane half)
- `t_lane_ui.start_track(length_s)`: allocate `ceil(length / 0.5)` empty bins (600 s when unknown); drop the ghost
- `t_lane_ui.set_ghost(lane_json | null)`, `t_lane_ui.to_json() -> t_lane_json` (0.5 s bins, rounded to 0.1, NaN to null)
- `lane_text(input) -> { title, artist, nums_html, right_html }`: pure; what the lane shows from stats, player, chain and view

## Proof
- none.
- Write the tests of `tests/ui/lane/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/lane/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/lane     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/lane/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/lane: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/lane` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
