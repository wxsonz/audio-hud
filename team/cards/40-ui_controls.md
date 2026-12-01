# Card 40: ui/controls

model: sonnet
wave: 2
depends on cards: 05 (ui/format), 08 (ui/view), 09 (ui/page) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/controls/**`
- `tests/ui/controls/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/controls/CONTRACT.md` (the job and the behaviours B1..) and `ui/controls/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Turn key presses, clicks and menus into requests to the folders that own the state.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 1673-1752 `pick PICK_COLS openPicker closePicker renderPicker choosePick` (the edit half is in `ui/layout`), `spick srcItems closeSrc renderSrcPicker srcToggle`, the picker mousedown listeners; 1754-1772 drag and drop; 1773-1779 `copyCard`; 1780-1810 `HELP`; 1812-1884 the context menu (`MI ctxEl ctxOpen ctxItems closeCtx withFocus openCtx` and listeners); 1886-1967 `doKey` and the keydown listener

## Judgement notes
- `apply_view()` is what the old `applyMods()` did after a view change (class toggles on `#app` and the modules, `layout.apply()`, face and text refresh). `ui/main.ts` provides it from the owners; you only call it.

## Publish
Fill the bodies of the stubs in `ui/controls/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `controls_create(deps) -> t_controls`: `deps` hold the owners' request functions (view, layout, nowplaying, feed, playlog, spectrogram, hover, theme, worker post)
- `t_controls.key(k: string) -> boolean`: run an action for a key name (`n`, `h`, `Escape`, `1`..`4`, ...); true when the browser default must be prevented (space)
- `t_controls.install(win)`: add the `keydown`, `contextmenu`, `mousedown`, drag and double-click listeners
- `controls_help_html() -> string`, `controls_track_card(input) -> string`: pure

## Proof
- none. The help text and card string are pure: pin them in your tests with the old strings copied from `hud.ts` lines 1776 and 1780-1810.
- Write the tests of `tests/ui/controls/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/controls/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/controls     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/controls/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/controls: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/controls` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.

## Carried over from card 08 (ui/view): key policy that lives here, not in view
- `j` / `k` on the spectrogram: when its depth would become 1, it jumps to 2 (or 0), as the old handler did; `view.set_depth("spec", 1)` itself allows 1.
- `n`: clamp focus to the number of shown modules, and post "heard" to the worker, as the old handler did; `view.set_focus` takes any index.
Pin both with a test in `tests/ui/controls/`.
