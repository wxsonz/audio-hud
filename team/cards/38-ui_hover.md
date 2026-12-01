# Card 38: ui/hover

model: haiku
wave: 2
depends on cards: none

## You may edit only
- `ui/hover/**`
- `tests/ui/hover/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/hover/CONTRACT.md` (the job and the behaviours B1..) and `ui/hover/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Show the hover tooltip: place it, hide it, and ask the canvas under the pointer for its text.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 1416-1435 `tipVisible lastMouse hideTip showTip hover`; 1553-1559 the two listeners; the `readout()` dispatch (1436) becomes `deps.readouts`

## Publish
Fill the bodies of the stubs in `ui/hover/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `hover_create(deps) -> t_hover`: `deps = { tip, areas, readouts, canvas_of, dpr }`; listens to `mousemove` and `mouseleave` on the areas
- `t_hover.show(text, x, y)`, `t_hover.hide()`, `t_hover.visible() -> boolean`, `t_hover.refresh()` (re-ask for the last pointer position)

## Proof
- none.
- Write the tests of `tests/ui/hover/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/hover/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/hover     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/hover/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/hover: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/hover` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
