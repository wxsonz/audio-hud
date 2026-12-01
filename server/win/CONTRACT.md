# CONTRACT: server/win/

## Job
Windows replacements for the Linux sources: capture with hudcap, now-playing from media controls, the apps list, and title-bar commands.

## Owns
- `win.ts`; the last `now` and apps list read from `hudcap.exe` and `media.ps1`

## Publishes (others may use this, and only this)
- `win_start(deps) -> t_win`: `deps = { exec, publish, hudcap_path, repo_dir, now_ms? }`; starts the two JSON-line readers; `now_ms` (ms epoch, default `Date.now`) stamps `at`, tests pass a fixed one
- `t_win.routes() -> t_route_entry[]`: `GET /pcm` (hudcap capture, `tap=apps` include/exclude by pid), `GET /win`, `POST /win?cmd=min|max|close|drag|clip`
- `t_win.refresh()`: publish `now` from the last media line

## Uses
- `server/exec`: `t_exec exec_watch`
- `server/http`: `t_route_entry`
- `shared/`: `t_now t_chain`

## Behaviours (one test each, tests/server/win/)
- **B1** When `media.ps1` prints a JSON line, then `now` is published with `player: "spotify"` and `at`, once when its key changed.
- **B2** When `hudcap apps` prints `{device, rate, apps}`, then `chain` is published with `graph: null`, `volumeDb: null` and `ee` off.
- **B3** When `/pcm` asks `tap=apps&only=x` and x is not playing yet, then 503 (the page retries).
- **B4** When `/win?cmd=` is not one of the five, then 200 `{ok:true}` and nothing is run; `clip` starts at most one `hudcap win clip`.
- **B5** On Linux (`is_windows` false) `main.ts` never registers this folder, so `/win` is 404.

## Rules here
- Cannot be run on Linux: test the parsing with fake lines through a fake `t_exec`. Keep the code identical to the old one apart from restyling.

## Done when
- `npm run check:folder server/win` passes.
