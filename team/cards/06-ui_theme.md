# Card 06: ui/theme

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `ui/theme/**`
- `tests/ui/theme/**`
- `tests/golden/subject_ui_theme.ts`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/theme/CONTRACT.md` (the job and the behaviours B1..) and `ui/theme/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Hold the colours: the theme roles, the heatmap palettes and the colour mappings built from them.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 35-49 `Theme APP_DEFAULT T hex rgba OK WARN BAD`; 51-102 `PALETTES PAL_NAMES palName followGhostty palKey LUT bandColor buildLut lutCss dirRgb freqRgb setPalette` (`lutCss` is unused: drop it); 103-125 `applyTheme`; 1969-1981 `themeText resolveTheme` (the `pollTheme` timer is NOT moved: decision 007)
- The page's `store` object (line 29-32) is `lib_store_create`.

## Publish
Fill the bodies of the stubs in `ui/theme/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `theme_create(deps) -> t_theme`: `deps = { store, root_style, prefers_dark, on_change }`; `t_theme` = `t_theme_view` plus the setters below
- `t_theme.apply(roles)`: take a roles object (merged over `APP_DEFAULT`), set the CSS variables, rebuild palettes and colours, call `on_change`
- `t_theme.resolve(json_text)`: parse a `/theme` reply, pick `schemes.single`, else dark or light by `prefers_dark`, else the first, else `app`; restore the saved palette for that source; `apply`
- `t_theme.next_palette() -> string`, `t_theme.set_palette(name)`: cycle `theme flame magma ice viridis spectral mono stereo`; saved per source (`palette.ghostty` / `palette.app`)
- `theme_hex(h) -> number[]`, `theme_rgba(h, a) -> string`: pure (old `hex`, `rgba`)
- constants `APP_DEFAULT`, `PALETTE_NAMES`

## Proof
- `tests/golden/ui_theme.test.ts` -> `tests/golden/subject_ui_theme.ts` imports `ui/theme/index.ts` (`hex` to `theme_hex`, `rgba` to `theme_rgba`).
- Write the tests of `tests/ui/theme/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/theme/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/theme     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/theme/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `ui/theme: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/theme` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
