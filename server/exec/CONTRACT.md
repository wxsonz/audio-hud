# CONTRACT: server/exec/

## Job
Start external programs (run one and read its output, or watch one and read its lines): the only place that spawns.

## Owns
- `exec.ts`

## Publishes (others may use this, and only this)
- `exec_create(env?) -> t_exec`: `env` replaces the child environment (tests pass `PATH` of fake programs, PROOF-9)
- `t_exec.run(cmd, args, timeout_ms?) -> Promise<string>`: stdout, or "" on any failure or timeout (default 4000 ms, 16 MB buffer)
- `t_exec.spawn(cmd, args) -> ChildProcess`: stdio `[ignore, pipe, ignore]`, `windowsHide` on Windows; throws are the caller's `try`
- `exec_watch(exec, spec) -> () => void`: `spec` = `{ cmd, args, on_text, restart_ms?, on_exit? }`; spawn, call `on_text(chunk)` for each stdout chunk, respawn after exit or error (default 3000 ms), once per death; the returned function stops it

## Uses
- nothing

## Behaviours (one test each, tests/server/exec/)
- **B1** When the program is missing, then `run` resolves "" and nothing throws.
- **B2** When the program prints, then `run` resolves its stdout as text.
- **B3** When the program runs longer than `timeout_ms`, then `run` resolves "" and the child is killed.
- **B4** When a watched program exits, then it is started again after `restart_ms`, exactly once per exit.
- **B5** When the stop function is called, then the child is killed and not restarted.
- **B6** When `env` is given, then the child sees only that environment.
- **B7** When a watched program dies, then `on_exit` runs once per death, before the restart; after the stop function it does not run.

## Rules here
- No other folder imports `node:child_process`; a check (`no_cross`) enforces it.
- No logic about what the programs are: that is the caller's.

## Done when
- `npm run check:folder server/exec` passes.
