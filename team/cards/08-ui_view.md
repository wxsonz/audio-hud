# Card 08: ui/view

model: sonnet
wave: 1
depends on cards: none

## You may edit only
- `ui/view/**`
- `tests/ui/view/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/view/CONTRACT.md` (the job and the behaviours B1..) and `ui/view/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Hold the user's view choices (nerd level, depth per module, focus, pause, spectrogram tilt and gain, beat offset, help) and remember them.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 154-163 `gain tilt offsetMs nerdLvl nerd full paused helpOn` (`nerd` and `full` are derived: `nerd_level() > 0`, `=== 2`); 1595-1597 `depth focus maxDepth`; the writes in `doKey`: `n` (1913-1918), `j`/`k` depth (1926-1931), `,` `.` (1951), `t` `[` `]` (1958-1959), space (1961), `?` and `Esc` (1911-1912)
- The old `store` keys: `nerd tilt gain offset` (and `tap`, `palette.*`, owned elsewhere).

## Publish
Fill the bodies of the stubs in `ui/view/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `view_create(store) -> t_view`: `t_view` = `t_view_view` plus the requests below
- requests: `set_nerd_level(n)`, `next_nerd_level()`, `set_depth(id, d)`, `reset_depths()`, `set_paused(b)`, `toggle_tilt()`, `add_spec_gain_db(d)`, `shift_offset_ms(d)`, `set_fps(n)`, `focus()` / `set_focus(i)`, `help_on()` / `toggle_help()` / `close_help()`
- `view_max_depth(id) -> number`: 0 for `radar track chain`, else 2

## Proof
- none.
- Write the tests of `tests/ui/view/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/view/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/view     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/view/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/view: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/view` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
