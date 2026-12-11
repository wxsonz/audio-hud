# CONTRACT: ui/update/

## Job
Show a dim "update vX.Y.Z" link in the lane when the server says a newer release exists, and keep the menu's setting that turns the check off. Say when the server started again, so the page reloads with its code (decision 015).

## Owns
- `update.ts`: the note's html, the parsed event, the setting in the page's store (`update_check`)

## Publishes (others may use this, and only this)
- `update_create(store) -> t_update_ui`: `on_event(json_text)` (the SSE `update` event), `enabled()`, `set_enabled(on)` (writes the store), `note()` (the lane's html, `""` when off or nothing is newer), `on_boot(json_text) -> boolean` (the SSE `boot` event: true when the page must reload)
- `update_boot_of(json_text) -> string | null`, `update_info_of(json_text) -> t_update_info | null`, `update_note_html(info, on) -> string`: pure

## Uses
- `shared/`: `t_update_info`
- `lib/`: `t_store`
- `ui/format`: `format_escape`

## Behaviours (one test each, tests/ui/update/)
- **B1** `update_info_of` reads `{version, url}` text; anything else, including bad JSON, is null.
- **B2** `update_note_html` is `<a class="upd" href=url target="_blank" rel="noopener">update vX.Y.Z</a>` with the text escaped; `""` when off or when there is no info.
- **B3** When no setting is stored, then the check is on; `set_enabled(false)` stores `0` and `set_enabled(true)` stores `1`.
- **B4** When an `update` event arrives, then `note()` shows the link while the setting is on, and nothing once it is off.
- **B5** The first `boot` id is the page's server and `on_boot` gives false; a later different id gives true (the page reloads); the same id again, or a boot that is not `{id}` text, gives false.

## Rules here
- The page never fetches; the server asks GitHub. This folder only shows what it was told.

## Done when
- `npm run check:folder ui/update` passes.
