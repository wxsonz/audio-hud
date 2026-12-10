# CONTRACT: server/look/

## Job
Keep the look settings every window of the page shares (decision 014): save them, and send them to every page as the event `look`.

## Owns
- `look.ts`; the file `<conf_dir>/look.json`

## Publishes (others may use this, and only this)
- `look_start({ conf_dir, publish }) -> t_look`: reads `look.json` once and, when it holds settings, calls `publish(json_text)` (server/main sends it as the event `look`, so later pages get it in their replay)
- `t_look.routes() -> t_route_entry[]`: `PUT /look`

## Uses
- `server/http`: `t_route_entry http_json`
- `shared/`: `LOOK_KEYS LOOK_VALUE_MAX t_look_file`

## Behaviours (one test each, tests/server/look/)
- **B1** When `look.json` holds settings, then `look_start` publishes them once; when there is no file, or it is not JSON, nothing is published.
- **B2** When `PUT /look` carries a JSON object, then its keys of `LOOK_KEYS` with a string value of at most `LOOK_VALUE_MAX` characters are merged over the saved ones, the file holds the result, it is published, and the answer is `{"ok":true}`; other keys and values are dropped.
- **B3** When `PUT /look` carries anything but a JSON object, then 400 `{"ok":false}`, the file is untouched and nothing is published.
- **B4** When the write fails, then 500 `{"ok":false}` and nothing is published; the new bytes go to a temp file in the same folder, then `rename` (TS-9), so the old file stays whole.

## Rules here
- Only this folder writes `look.json` (FLOW-1). The values are the page's business; this folder keeps only the known keys and short strings (CODE-6).

## Done when
- `npm run check:folder server/look` passes.
