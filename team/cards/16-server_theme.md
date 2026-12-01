# Card 16: server/theme

model: sonnet
wave: 2
depends on cards: none

## You may edit only
- `server/theme/**`
- `tests/server/theme/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/theme/CONTRACT.md` (the job and the behaviours B1..) and `server/theme/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Read the terminal's colour scheme and the app theme, answer `/theme`, and say when the scheme files change.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` line 26 `readJson`; 407-415 the `/theme` branch (huewire first, then gcs; CORS for the Spotify origin)

## Judgement notes
- `theme_watch` is new (old page polled `/theme` every 2 s). Test it with a temp dir and a real `fs.writeFileSync`.

## Publish
Fill the bodies of the stubs in `server/theme/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `theme_route(deps) -> t_route_entry`: `GET /theme`; `deps = { cache_dir, app_theme_file }`
- `theme_watch(cache_dir, on_change) -> () => void`: `fs.watch` on each scheme directory that exists; calls `on_change` (debounced 100 ms); returns a stop function

## Proof
- `tests/golden/data/server_theme.json` (compare in-process with a temp cache dir).
- Write the tests of `tests/server/theme/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/theme/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/theme     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/theme/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/theme: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/theme` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
