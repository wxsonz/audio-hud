# CONTRACT: server/theme/

## Job
Read the terminal's colour scheme and the app theme, answer `/theme`, and say when the scheme files change.

## Owns
- `theme.ts`

## Publishes (others may use this, and only this)
- `theme_route(deps) -> t_route_entry`: `GET /theme`; `deps = { cache_dir, app_theme_file }`
- `theme_watch(cache_dir, on_change) -> () => void`: `fs.watch` on each scheme directory that exists; calls `on_change` (debounced 100 ms); returns a stop function

## Uses
- `server/http`: `t_route_entry http_json`
- `shared/`: `t_theme_reply`

## Behaviours (one test each, tests/server/theme/)
- **B1** When `huewire/scheme.json` exists under the cache dir, then `ghostty` is its JSON; else `ghostty_colour_sync/scheme.json`; else null (`tests/golden/data/server_theme.json`).
- **B2** `app` is the JSON of the file `app_theme_file` names (`theme.json` now, `data/theme.json` after card 45), or `{}` when unreadable.
- **B3** When the request's `Origin` is `https://xpui.app.spotify.com`, then the answer carries `access-control-allow-origin` for that origin and `vary: origin`; for any other origin, neither.
- **B4** When a scheme file is rewritten (in place or by rename), then `on_change` is called once within 300 ms.
- **B5** When neither scheme directory exists, then `theme_watch` watches nothing, costs nothing, and the stop function is a no-op.
- **B6** When nothing changes, then no timer runs (idle costs zero; decision 007).

## Rules here
- Reads files at the edge; a bad scheme file is `null`, never a throw. No polling.

## Done when
- `npm run check:folder server/theme` passes.
