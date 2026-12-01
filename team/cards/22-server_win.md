# Card 22: server/win

model: haiku
wave: 2
depends on cards: 04 (server/exec) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `server/win/**`
- `tests/server/win/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/win/CONTRACT.md` (the job and the behaviours B1..) and `server/win/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Windows replacements for the Linux sources: capture with hudcap, now-playing from media controls, the apps list, and title-bar commands.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 164-203 `HUDCAP winNow winApps ... lines winChain` and the `if (WIN)` start; 416-437 the Windows `/pcm`; 523-530 `/win`

## Publish
Fill the bodies of the stubs in `server/win/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `win_start(deps) -> t_win`: `deps = { exec, publish, hudcap_path, repo_dir }`; starts the two JSON-line readers
- `t_win.routes() -> t_route_entry[]`: `GET /pcm` (hudcap capture, `tap=apps` include/exclude by pid), `GET /win`, `POST /win?cmd=min|max|close|drag|clip`
- `t_win.refresh()`: publish `now` from the last media line

## Proof
- none (Windows only). `server_static_routes.json` key `/win` pins the Linux 404.
- Write the tests of `tests/server/win/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/win/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/win     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/win/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/win: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/win` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
