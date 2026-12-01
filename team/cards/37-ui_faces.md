# Card 37: ui/faces

model: sonnet
wave: 2
depends on cards: 05 (ui/format), 07 (ui/surface), 09 (ui/page) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/faces/**`
- `tests/ui/faces/**`
- `tests/golden/subject_ui_faces.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/faces/CONTRACT.md` (the job and the behaviours B1..) and `ui/faces/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Arrange each tile's numbers (its face) to fit the tile: choose the mode, the columns and the font size, and write them.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 1032-1037 `Cell C Fl vlen`; 1315-1413 `FLOOR CAP CHW LH GAP MIN_PIC ROUND Plan plans arrMode lab colsW packFill packRows plan box layoutFace` (`arrMode` and `lab` read `depth`, `nerd`, `nerdLvl`: take them from `deps.view`; `t.sec.classList.contains('extra')` becomes `extra_ids.includes(id)`; `queueLayout()` is `deps.request_layout()`)

## Judgement notes
- `face_cell` and `face_flag` are ALREADY WRITTEN in the stub because every tile folder needs them from day one: keep their behaviour, move them to `faces_cells.ts`, and add their tests.

## Publish
Fill the bodies of the stubs in `ui/faces/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `faces_create(deps) -> t_faces`: `deps = { view, tiles: Record<string, t_tile_dom>, extra_ids, request_layout }`; `t_faces.layout(id, cells)`, `t_faces.arr_mode(id) -> "" | num | stack | side`, `t_faces.carries_values(id) -> boolean`
- `face_cell(k, v, u?, p?) -> t_cell` (old `C`), `face_flag(h, p?) -> t_cell` (old `Fl`), `face_visible_length(html) -> number` (old `vlen`)
- `face_cols_width(lens, c)`, `face_pack_fill(lens, w, h)`, `face_pack_rows(lens, w, px)`, `face_plan(input: t_plan_input) -> t_plan`: pure; `input` = `{ id, mode, prios, lens, w, h, key }`

## Proof
- `tests/golden/ui_faces.test.ts` -> `tests/golden/subject_ui_faces.ts` imports `ui/faces/index.ts` (`C` to `face_cell`, `Fl` to `face_flag`, `vlen` to `face_visible_length`, `colsW` to `face_cols_width`, `packFill` to `face_pack_fill`, `packRows` to `face_pack_rows`, and the old positional `plan(id, mode, prios, lens, W, H, key)` to `face_plan({ id, mode, prios, lens, w: W, h: H, key })`).
- Write the tests of `tests/ui/faces/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/faces/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/faces     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/faces/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `ui/faces: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/faces` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
