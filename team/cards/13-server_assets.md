# Card 13: server/assets

model: haiku
wave: 2
depends on cards: none

## You may edit only
- `server/assets/**`
- `tests/server/assets/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/assets/CONTRACT.md` (the job and the behaviours B1..) and `server/assets/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Serve the page and the browser's TypeScript modules with their types stripped.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 398-406 (`/` and the `/hud.js` `/dsp.js` `/worker.js` branch)

## Publish
Fill the bodies of the stubs in `server/assets/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `assets_routes(repo_dir) -> t_route_entry[]`: `GET /` (ui/page/index.html), `GET /ui/*`, `/dsp/*`, `/shared/*`, `/lib/*`

## Proof
- `tests/golden/data/server_static_routes.json`: the `/` entry changes ON PURPOSE (decision 003: URLs are `.ts` paths, `/hud.js` `/dsp.js` `/worker.js` are gone). Re-record only that file and say so in the commit: `GOLDEN_UPDATE=1 node --test tests/golden/server.test.ts` is the integration card's job; in your folder test assert the new behaviours directly.
- Write the tests of `tests/server/assets/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/assets/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/assets     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/assets/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/assets: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/assets` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
