# Card 43: server/main.ts, the wiring file of the server

model: sonnet
wave: 3
depends on cards: 03 (server/config), 04 (server/exec), 12 (server/http), 13 (server/assets), 14 (server/events), 15 (server/kwin), 16 (server/theme), 17 (server/layout), 18 (server/chain), 19 (server/mpris), 20 (server/capture), 21 (server/tracklog), 22 (server/win) (all built and green before you start)

## You may edit only
- `server/main.ts`, `tests/server/main/**`, `tests/golden/subject_server.ts`, `tests/golden/data/server_static_routes.json` (re-record, see below)

## Read first
- `team/COMMON.md`, `shared/http_routes.ts` (`ROUTES`), every `server/*/CONTRACT.md`, the old `server.ts` lines 1-16 and 555-563

## Job
Replace the transitional `server/main.ts` (it only imports the old `server.ts`) with the real wiring file (SHAPE-4): a flat list of calls, no logic.

## Order of the list
1. `config_read(process.env, process.platform, os.homedir(), repo_dir)`
2. `exec_create()`; `events_create()`
3. `quantum = await chain_default_quantum(exec)` (read once; PLAN.md rule 1)
4. start the sources with `publish = events.publish` and `has_clients = events.client_count`: `kwin_start`, `mpris_start`, `chain_start` (Linux) or `win_start` (Windows); `theme_watch` with `events.publish('theme', '{}')`
5. `events.on_connect`: `kwin.recheck`, `mpris.refresh`, `chain.poll_now`
6. routes: `assets_routes`, `theme_route`, `layout_routes`, `tracklog_routes(tracklog_open(data_dir))`, `capture_route` or `win.routes()`, `events.route()`, `kwin.route()`
7. `http_create(port, routes).listen(...)` and print `audio-hud: http://127.0.0.1:PORT (quantum N)` (the golden harness waits for that text)
8. `process.on('uncaughtException')` and `unhandledRejection` print `audio-hud:` and keep running (old lines 561-562)

## Proof
- `tests/server/main/main.test.ts`: the set of `method path` registered equals `ROUTES` in `shared/http_routes.ts` (a route in one and not the other fails).
- Flip `tests/golden/subject_server.ts` so `SERVER_ENTRY` is `server/main.ts`'s real entry (it already is: only the shim changes) and run `npm run golden:server`. Every golden must pass EXCEPT the ones changed on purpose:
  - `server_static_routes.json`: the `/` page bytes change (`ui/page/index.html`), and `/hud.js`, `/dsp.js`, `/worker.js` are now 404 (decision 003). Re-record with `GOLDEN_UPDATE=1 node --test tests/golden/server.test.ts`, then `git diff tests/golden/data` must show ONLY those keys. Say so in the commit.
  - `server_events_initial.json`, `server_vis_*`, `server_pcm_*`, `server_play_log.json`, `server_theme.json`, `server_layout.json`, `server_host_check.json` must be byte-identical. If one differs, a folder is wrong: report it, do not re-record.
- `npm run check:folder server` (all of `server/`).

## Do not
- put logic here (decisions belong in the folders)
- edit any `server/<job>/` folder (report a problem in one instead)
- delete `server.ts` (the integration card does)

## Done when
All goldens above pass, `node server/main.ts` starts and `curl -s http://127.0.0.1:7787/library` answers.


## Carried over from finished cards
- card 12 (server/http): routes match method and path, so `POST /` is now 404. The old server answered `/` for any method (golden `server_static_routes`, key `POST /` = 200). Keep 404 (decide it here, re-record that golden key in card 45 with the reason "only GET serves the page"), unless something needs POST /. Nothing in the repo or the Spotify theme does.
- card 12: the old "audio-hud: http://..." log line belongs here (on the server's `listening` event).
- card 16 (server/theme): pass `cache_dir` from server/config into `theme_route` / `theme_watch`.
- card 03 (server/config): `cache_dir` is the cache root (~/.cache), not ~/.cache/audio-hud.
- card 04 (server/exec): the MPRIS refresh-on-exit is card 19's `on_exit` (if it landed); check it's wired.
- card 14 (server/events): the old `checkDesk` call on a new /events client goes through events' `on_connect` hook; wire it here. The 15 s ping now runs only while a client is connected (on purpose).
- card 13 (server/assets): `/` serves `ui/page/index.html`; the old `/hud.js` `/dsp.js` `/worker.js` routes are gone (decision 003; the Spotify pane only uses /theme and /?embed=1).
- card 19 (server/mpris): call `mpris.refresh` from events' `on_connect`; refresh-on-exit is already inside mpris (exec `on_exit`, B7). The 5 s poll now starts on the first client and stops when none are left.
- card 22 (server/win): win readers share one line buffer across respawns; reset it from exec's `on_exit` (now exists) if cheap.
- card 15 (server/kwin): start kwin only on the non-Windows branch, and its recheck on connect only when not Windows (old server.ts ~203, `if (!WIN)`), or Windows would start gdbus/busctl. SSE connect sends `kwin.vis_json()`; mount `kwin.route()` for POST /vis. Its gdbus line buffer could be reset from exec `on_exit` too.
- card 18 (server/chain): `chain_start` deps need `now: () => Date.now()`; call `chain.poll_now()` on the first client connect (events `on_connect`), or the chain is never published; the 2 s poll stops by itself when no client is left. `poll_now` returns a Promise (may be ignored).
