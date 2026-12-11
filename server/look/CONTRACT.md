# CONTRACT: server/look/

## Job
Keep the look settings of each place (decisions 014, 015): save them, and send every place's to every page as the event `look`.

## Owns
- `look.ts`; the files `<conf_dir>/look.json` (main) and `<conf_dir>/look.<place>.json` (any other place)

## Publishes (others may use this, and only this)
- `look_start({ conf_dir, publish }) -> t_look`: reads every place's file once and calls `publish(json_text)` with `{ <place>: settings }` (`{}` when none has any) (server/main sends it as the event `look`, so later pages get it in their replay)
- `t_look.routes() -> t_route_entry[]`: `PUT /look?place=` (main when absent)

## Uses
- `server/http`: `t_route_entry http_json`
- `shared/`: `LOOK_KEYS LOOK_VALUE_MAX PLACE_MAIN PLACE_PATTERN t_look_file t_look_event`

## Behaviours (one test each, tests/server/look/)
- **B1** `look_start` publishes every place's saved settings once, by place (`look.json` is `main`, `look.<place>.json` is that place; a file whose name is not a place name, or that is not JSON, is left out); with none it publishes `{}`, so a page sees that its place has nothing yet.
- **B2** When `PUT /look?place=` carries a JSON object, then its keys of `LOOK_KEYS` with a string value of at most `LOOK_VALUE_MAX` characters are merged over that place's saved ones, its file holds the result, every place's settings are published, and the answer is `{"ok":true}`; other keys and values are dropped.
- **B3** When `PUT /look` carries anything but a JSON object, or a `place` that does not match `PLACE_PATTERN`, then 400 `{"ok":false}`, no file is written and nothing is published.
- **B4** When the write fails, then 500 `{"ok":false}` and nothing is published; the new bytes go to a temp file in the same folder, then `rename` (TS-9), so the old file stays whole.

## Rules here
- Only this folder writes the `look*.json` files (FLOW-1); the settings of every place live in the `t_look` object between requests. The values are the page's business; this folder keeps only the known keys and short strings (CODE-6).

## Done when
- `npm run check:folder server/look` passes.
