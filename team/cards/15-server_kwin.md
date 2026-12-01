# Card 15: server/kwin

model: haiku
wave: 2
depends on cards: 04 (server/exec) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `server/kwin/**`
- `tests/server/kwin/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/kwin/CONTRACT.md` (the job and the behaviours B1..) and `server/kwin/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Know whether the HUD window is on screen under KWin (its desktop is current, or Simple Grid is up).

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 121-163 `hudOnDesk gridOn lastVis visState pushVis kwin hudUuid checkDesk scheduleDesk watchDesk`; 496-501 the `/vis` branch

## Publish
Fill the bodies of the stubs in `server/kwin/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `kwin_start(deps) -> t_kwin`: `deps = { exec, publish }`; watches `currentChanged` on D-Bus, checks the window's desktop, publishes `vis` when it changes
- `t_kwin.recheck()`: check now (called on every new event client)
- `t_kwin.route() -> t_route_entry`: `POST /vis?grid=1|0&s=<screen>` (Simple Grid)
- `t_kwin.vis_json() -> string`: `{"on":true|false}`

## Proof
- `server.test.ts` sections `server_vis_kwin`, `server_vis_no_kwin`: in your folder test, drive `kwin_start` with `exec_create({ PATH: shims })` and compare the published `vis` sequence with those golden files.
- Write the tests of `tests/server/kwin/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/kwin/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/kwin     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/kwin/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/kwin: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/kwin` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
