# Card 12: server/http

model: sonnet
wave: 2
depends on cards: none

## You may edit only
- `server/http/**`
- `tests/server/http/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/http/CONTRACT.md` (the job and the behaviours B1..) and `server/http/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Accept local HTTP requests: check the Host header, route by method and path, and send replies.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 381-392 `allowedHosts sendJson readBody`; 394-396 Host check and URL parse; 552-563 404, error guard, `createServer`, `clientError`

## Judgement notes
- `http_json` and `http_read_body` are ALREADY WRITTEN in the stub because other folders' handlers need them from day one: keep their behaviour, move them into `http.ts`, and add their tests.
- The `process.on('uncaughtException')` lines (561-562) stay in `server/main.ts`: they are the shell's, not the router's.

## Publish
Fill the bodies of the stubs in `server/http/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `http_create(port, routes) -> Server`: listens on 127.0.0.1; every request first passes the Host check (`127.0.0.1:PORT` or `localhost:PORT`, else 403 `forbidden`)
- types `t_route_entry`, `t_request`, `t_reply`, `t_handler`, `t_stream_handler`
- `http_json(status, body) -> t_reply`: JSON with `cache-control: no-store`
- `http_read_body(req, limit_bytes) -> Promise<string>`: at most `HTTP_BODY_LIMIT_BYTES` (8 MiB); more is cut, not an error

## Proof
- `tests/golden/data/server_host_check.json` (compare in-process with a tiny route table), `server_static_routes.json` keys `POST /` (404) and `/nope`.
- Write the tests of `tests/server/http/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/http/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/http     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/http/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/http: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/http` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
