# Card 19: server/mpris

model: haiku
wave: 2
depends on cards: 04 (server/exec) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `server/mpris/**`
- `tests/server/mpris/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/mpris/CONTRACT.md` (the job and the behaviours B1..) and `server/mpris/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Read what the player is doing over MPRIS and publish it as `now`.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 64-105 `stoppedNow unwrap readNow refreshTimer refreshing key refreshNow scheduleRefresh`; 106-120 `watchMpris`; 204-205 the start-up refresh and 5 s interval

## Publish
Fill the bodies of the stubs in `server/mpris/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `mpris_start(deps) -> t_mpris`: `deps = { exec, publish, player_name }`; watches `PropertiesChanged`/`Seeked` on D-Bus, refreshes (debounced 50 ms), re-reads every 5 s while a client is connected
- `t_mpris.refresh()`: read and publish now (first client, forced)
- `mpris_read_now(exec, player_name) -> Promise<t_now>`: one `GetAll`, pure parse of the answer
- `mpris_now_key(n) -> string`: the change key (`at` zeroed, position ignored while Playing)

## Proof
- `server_events_initial.json` key `now`; `server_events_now_change.json`.
- Write the tests of `tests/server/mpris/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/mpris/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/mpris     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/mpris/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/mpris: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/mpris` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
