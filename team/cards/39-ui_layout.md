# Card 39: ui/layout

model: sonnet
wave: 2
depends on cards: 09 (ui/page) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/layout/**`
- `tests/ui/layout/**`
- `tests/golden/subject_ui_layout.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/layout/CONTRACT.md` (the job and the behaviours B1..) and `ui/layout/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Own the modules and the four layouts: which visualizers show, in what order and width, and how they are saved.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 1562-1600 `ModDef MOD_DEFS DEF Slot Layout mkSlots DEFAULT_LAYOUTS layouts cur parkEl pickerEl slots slotOn shownIds`; 1598-1601 `GLANCE_W NERD_W FULL_W`; 1602-1628 `applyLayout applyMods` (the class toggles on `#app` and the `focus`/`d1`/`d2` classes belong to `ui/main`'s `on_change`; here only the module placement); 1629-1656 `saveLayouts sanitize loadLayouts`; 1657-1672 `edited focusedSlot moveFocused moveSlot`; 1695-1708 `choosePick` (the edit, not the picker); 1934-1949 the `x < > o R` edits of `doKey`

## Judgement notes
- `layout_sanitize` must work without the DOM: the old one read `DEF`. Use a plain table of the 13 ids (`layout_defs.ts`) and let `defs()` attach elements.

## Publish
Fill the bodies of the stubs in `ui/layout/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `layout_create(deps) -> t_layout_ui`: `deps = { dom, view, player, fetch_json, put_json, get_sources, queue_layout, on_change }`
- `t_layout_ui.shown_ids() -> string[]`, `slots()`, `cur()`, `names()`, `defs() -> t_mod_def[]`, `def(id)`
- `t_layout_ui.apply()`: reorder the module elements, show or hide, set flex-grow from the width tables; `t_layout_ui.load() -> Promise<t_layout_file | null>`; `save()` (debounced 300 ms)
- edits: `switch_to(i)`, `move_focused(dir)`, `move_slot(id, target, after)`, `choose(mode, at, id)`, `remove_at(i)`, `scale_width(i, factor)`, `toggle_nerd_only(i)`, `reset_current()`
- pure: `layout_defaults() -> t_layout[]`, `layout_make_slots(ids, nerd_ids?)`, `layout_sanitize(raw, i) -> t_layout`

## Proof
- `tests/golden/ui_layout.test.ts` -> `tests/golden/subject_ui_layout.ts` imports `ui/layout/index.ts` (`mkSlots` to `layout_make_slots`, `DEFAULT_LAYOUTS` to `layout_defaults`, `sanitize` to `layout_sanitize`).
- Write the tests of `tests/ui/layout/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/layout/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/layout     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/layout/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `ui/layout: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/layout` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
