# CONTRACT: server/kwin/

## Job
Know whether the HUD window is on screen under KWin (its desktop is current, or Simple Grid is up).

## Owns
- `kwin.ts`: `hud_on_desk`, the set of screens whose grid is up, the window uuid

## Publishes (others may use this, and only this)
- `kwin_start(deps) -> t_kwin`: `deps = { exec, publish }`; watches `currentChanged` on D-Bus, checks the window's desktop, publishes `vis` when it changes
- `t_kwin.recheck()`: check now (called on every new event client)
- `t_kwin.route() -> t_route_entry`: `POST /vis?grid=1|0&s=<screen>` (Simple Grid)
- `t_kwin.vis_json() -> string`: `{"on":true|false}`

## Uses
- `server/exec`: `t_exec exec_watch`
- `server/http`: `t_route_entry http_json`
- `shared/`: `t_vis`

## Behaviours (one test each, tests/server/kwin/)
- **B1** When KWin is not there (no answer to `current`), then `vis` stays `{"on":true}`.
- **B2** When the HUD window is on another desktop or minimised, then `vis` becomes `{"on":false}`.
- **B3** When Simple Grid posts `grid=1` for a screen, then `vis` is `on` while any screen's grid is up; when the last goes down, then it rechecks the desktop.
- **B4** When the value did not change, then nothing is published (`tests/golden/data/server_vis_kwin.json`, `server_vis_no_kwin.json`).
- **B5** When no client is connected, then no check runs on a timer; a check runs on `currentChanged` and on connect only.
- **B6** When `s` is not 1-64 printable ASCII characters, or a 17th screen posts `grid=1`, then 400 `{ok:false}` and nothing changes (at most 16 screens are held).

## Rules here
- PLAN.md rule 3: the page stops drawing while `vis` is false; do not change when it flips.

## Done when
- `npm run check:folder server/kwin` passes.
