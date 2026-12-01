# CONTRACT: server/layout/

## Job
Keep the user's layout file: read it for the page, replace it atomically.

## Owns
- `layout.ts`; the file `<conf_dir>/layout.json`

## Publishes (others may use this, and only this)
- `layout_routes(conf_dir) -> t_route_entry[]`: `GET /layout`, `PUT /layout`

## Uses
- `server/http`: `t_route_entry http_json http_read_body`
- `shared/`: `t_layout_file`

## Behaviours (one test each, tests/server/layout/)
- **B1** When no file exists or it is not JSON, then `GET` answers `{}`.
- **B2** When `PUT` carries JSON with a `layouts` array, then the file holds `JSON.stringify(body, null, 1)` and the answer is `{"ok":true}` (`tests/golden/data/server_layout.json`).
- **B3** When `PUT` carries anything else, then 400 `{"ok":false}` and the file is untouched.
- **B4** When the write fails, then 500 `{"ok":false}`.
- **B5** When a write is interrupted, then the old file is intact: the new bytes go to a temp file in the same folder, then `rename` (TS-9).

## Rules here
- Only this folder writes `layout.json` (FLOW-1). Content is the page's business; this folder checks only that `layouts` is an array (CODE-6: the page sanitises).

## Done when
- `npm run check:folder server/layout` passes.
