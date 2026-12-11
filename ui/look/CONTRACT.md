# CONTRACT: ui/look/

## Job
Keep the look settings the same in every window of one place (decisions 014, 015): the page's store, with its look keys sent to the server and taken back from it.

## Owns
- `look.ts`; nothing of its own but the wrapping: the values live in the page's store

## Publishes (others may use this, and only this)
- `look_create({ store, place, put, on_change }) -> t_look`: `place` is this window's place (ui/main checked it); `put` sends to that place
- `t_look.store`: the `t_store` the page's owners use (ui/main hands it to them); `get` reads the page's store; `set` writes it and, when the key is in `LOOK_KEYS` and its value changed, calls `put` with every look key the store has
- `t_look.receive(json_text)`: the SSE event `look` (every place's settings); this place's look keys whose value differs are written to the page's store (not sent back), then `on_change()` runs once; the look keys this page has and the place lacks are sent with `put`
- `t_look.snapshot() -> t_look_file`: every look key the page's store has (a new place starts as a copy)
- `t_look.places() -> string[]`: `main`, this place and the places of the last event, sorted, once each

## Uses
- `shared/`: `LOOK_KEYS LOOK_VALUE_MAX PLACE_MAIN t_look_file`
- `lib/`: `t_store`

## Behaviours (one test each, tests/ui/look/)
- **B1** When an owner sets a look key to a new value, then the page's store holds it and `put` gets every look key the store has; setting the same value again, or setting a key outside `LOOK_KEYS`, sends nothing.
- **B2** When `receive` gets settings for this place that differ, then they are in the page's store, nothing is sent, and `on_change` runs once; another place's settings, settings equal to the store's, keys outside `LOOK_KEYS`, values that are not short strings, and text that is not a JSON object change nothing and do not call `on_change`.
- **B3** `places()` is `main`, this place and the last event's places, sorted; `snapshot()` is every look key the store has.
- **B4** When the event's settings for this place lack look keys this page has (no place yet, or keys nobody set there), then `put` gets just those, once; the keys the place has are taken as they are. So the first page to connect seeds its place and the others adopt it, and the next event (which has them) sends nothing.

## Rules here
- FLOW-2: this folder applies nothing itself; the owners (ui/theme, ui/view) read their settings again when `on_change` runs.

## Done when
- `npm run check:folder ui/look` passes.
