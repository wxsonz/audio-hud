# Card 18: server/chain

model: haiku
wave: 2
depends on cards: 04 (server/exec) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `server/chain/**`
- `tests/server/chain/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/chain/CONTRACT.md` (the job and the behaviours B1..) and `server/chain/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Read the PipeWire audio chain (graph quantum, default sink, xruns, Spotify's stream, apps) and Easy Effects' state, and publish it as `chain`.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 28-41 `Obj listSinks getDefaultSink parseSettings`; 39-41 default quantum at start; 207-256 `readEE` (+ `mtime`, `readText`); 300-379 `Driver driverCache readDriver pollChain`

## Judgement notes
- Poll only `while has_clients()`: the interval stays armed but returns at once when nobody listens; or stop and restart it on `poll_now`. No process may start while no client is connected (test with the shim call log).

## Publish
Fill the bodies of the stubs in `server/chain/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `chain_start(deps) -> t_chain_poller`: `deps = { exec, publish, has_clients, ee_db, ee_presets }`; polls every 2 s while `has_clients()`, publishes `chain` only when the JSON changed
- `t_chain_poller.poll_now()`: poll once now (called when the first client connects)
- `chain_default_quantum(exec) -> Promise<number>`: `clock.quantum` of the graph, read once at start (1024 when unknown)
- `chain_list_sinks(exec) -> Promise<t_sink[]>`, `chain_default_sink(exec) -> Promise<string>`
- `chain_parse_settings(text)`, `chain_parse_pw_top(text, sink)`: pure parsers (tested directly)

## Proof
- `server_events_initial.json` key `chain` / `chain_text`, produced with `make_shims` + `write_easy_effects` from `tests/golden/server_fixtures.ts`. Use `golden_read('server_events_initial')` and `assert.deepEqual`.
- Write the tests of `tests/server/chain/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/chain/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/chain     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/chain/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/chain: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/chain` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
