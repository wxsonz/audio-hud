# Card 20: server/capture

model: haiku
wave: 2
depends on cards: 04 (server/exec), 18 (server/chain) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `server/capture/**`
- `tests/server/capture/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/capture/CONTRACT.md` (the job and the behaviours B1..) and `server/capture/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Serve the raw PCM of a tap: start `pw-record` at the graph's quantum on the right target, and link chosen apps into an app capture.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 258-298 `appsTapN manageAppLinks`; 463-486 the sink-tap branch; 438-462 the apps branch; the Windows branch (416-437) goes to `server/win`

## Publish
Fill the bodies of the stubs in `server/capture/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `capture_route(deps) -> t_route_entry`: `GET /pcm?tap=track|heard|<sink>` and `tap=apps&only=a,b` / `&except=a`; `deps = { exec, quantum }`
- `capture_pw_record_args(tap_node, target, quantum) -> string[]`: the argument list (pure; tested against `server_pcm_taps.json`)

## Proof
- `server_pcm_taps.json`, `server_pcm_apps.json` (use `make_shims`, `record_keep_ms: 1500` for apps).
- Write the tests of `tests/server/capture/*.test.ts`: one per behaviour B1..B8, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/capture/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/capture     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/capture/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/capture: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/capture` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
