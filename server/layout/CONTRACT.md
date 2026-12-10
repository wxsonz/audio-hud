# CONTRACT: server/layout/

## Job
Keep the user's layout files, one per place (decision 015): read them for the page, replace them atomically.

## Owns
- `layout.ts`; the files `<conf_dir>/layout.json` (main) and `<conf_dir>/layout.<place>.json` (any other place)

## Publishes (others may use this, and only this)
- `layout_routes(conf_dir) -> t_route_entry[]`: `GET /layout?place=`, `PUT /layout?place=` (main when absent)

## Uses
- `server/http`: `t_route_entry http_json http_read_body`
- `shared/`: `t_layout_file`, `PLACE_MAIN PLACE_PATTERN`

## Behaviours (one test each, tests/server/layout/)
- **B1** When no file exists or it is not JSON, then `GET` answers `{}`.
- **B2** When `PUT` carries JSON with a `layouts` array, then the file holds `JSON.stringify(body, null, 1)` and the answer is `{"ok":true}` (`tests/golden/data/server_layout.json`).
- **B3** When `PUT` carries anything else, then 400 `{"ok":false}` and the file is untouched.
- **B4** When the write fails, then 500 `{"ok":false}`.
- **B5** When a write is interrupted, then the old file is intact: the new bytes go to a temp file in the same folder, then `rename` (TS-9).
- **B6** When `?place=` names a place other than main, then `GET` and `PUT` use `layout.<place>.json` and leave `layout.json` alone; a `place` that does not match `PLACE_PATTERN` is 400 `{"ok":false}` for both, and no file is touched.

## Rules here
- Only this folder writes the `layout*.json` files (FLOW-1). Content is the page's business; this folder checks only that `layouts` is an array (CODE-6: the page sanitises).

## Done when
- `npm run check:folder server/layout` passes.
