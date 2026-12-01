# Card 04: server/exec

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `server/exec/**`
- `tests/server/exec/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/exec/CONTRACT.md` (the job and the behaviours B1..) and `server/exec/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Start external programs (run one and read its output, or watch one and read its lines): the only place that spawns.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 19-24 `run`; 106-120 `watchMpris` and 150-163 `watchDesk` and 168-180 `lines` (three copies of one idea: spawn, read, respawn after 3 s) -> `exec_watch`

## Judgement notes
- `exec_watch` hands raw text chunks; line splitting stays with the caller (mpris splits on `\n`, win parses JSON lines).

## Publish
Fill the bodies of the stubs in `server/exec/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `exec_create(env?) -> t_exec`: `env` replaces the child environment (tests pass `PATH` of fake programs, PROOF-9)
- `t_exec.run(cmd, args, timeout_ms?) -> Promise<string>`: stdout, or "" on any failure or timeout (default 4000 ms, 16 MB buffer)
- `t_exec.spawn(cmd, args) -> ChildProcess`: stdio `[ignore, pipe, ignore]`, `windowsHide` on Windows; throws are the caller's `try`
- `exec_watch(exec, spec) -> () => void`: `spec` = `{ cmd, args, on_text, restart_ms? }`; spawn, call `on_text(chunk)` for each stdout chunk, respawn after exit or error (default 3000 ms), once per death; the returned function stops it

## Proof
- Test with the shell shims of `tests/golden/server_harness.ts` (`make_shims` + `exec_create({ PATH: bin, FAKE_DIR })`).
- Write the tests of `tests/server/exec/*.test.ts`: one per behaviour B1..B6, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/exec/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/exec     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/exec/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/exec: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/exec` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
