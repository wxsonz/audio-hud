# Card 14: server/events

model: haiku
wave: 2
depends on cards: none

## You may edit only
- `server/events/**`
- `tests/server/events/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/events/CONTRACT.md` (the job and the behaviours B1..) and `server/events/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Keep the open event streams: send each client the latest of every event on connect and every change after.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 57-62 `clients lastNow lastChain sse broadcast` + the 15 s ping `setInterval` (now only while a client is connected); 487-495 the `/events` branch

## Publish
Fill the bodies of the stubs in `server/events/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `events_create() -> t_events`
- `t_events.publish(name, json_text)`: remember it as the latest and send it to every client
- `t_events.latest(name) -> string | null`
- `t_events.client_count() -> number`
- `t_events.on_connect(fn)`: `fn` runs after a client has its replay (for the owners that refresh on demand)
- `t_events.route() -> t_route_entry`: `GET /events`

## Proof
- `tests/golden/data/server_events_initial.json` (the order and shape of the replay).
- Write the tests of `tests/server/events/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/events/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/events     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/events/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/events: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/events` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
