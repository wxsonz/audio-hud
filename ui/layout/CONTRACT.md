# CONTRACT: ui/layout/

## Job
Own the modules and the four layouts: which visualizers show, in what order and width, and how they are saved.

## Owns
- `layout.ts` (slots, shown ids, apply to the DOM), `layout_edit.ts` (move, swap, add, remove, width), `layout_file.ts` (defaults, sanitize, load, save), `layout_defs.ts` (the module table); the slots and the current layout index

## Publishes (others may use this, and only this)
- `layout_create(deps) -> t_layout_ui`: `deps = { dom, view, player, fetch_json, put_json, get_sources, queue_layout, on_change, set_timer, clear_timer }` (the timer of the debounced save)
- `t_layout_ui.shown_ids() -> string[]`, `slots()`, `cur()`, `names()`, `defs() -> t_mod_def[]`, `def(id)`
- `t_layout_ui.apply()`: reorder the module elements, show or hide, set flex-grow from the width tables; `t_layout_ui.load() -> Promise<t_layout_file | null>`; `save()` (debounced 300 ms)
- edits: `switch_to(i)`, `move_focused(dir)`, `move_slot(id, target, after)`, `choose(mode, at, id)`, `remove_at(i)`, `scale_width(i, factor)`, `toggle_nerd_only(i)`, `reset_current()`
- pure: `layout_defaults() -> t_layout[]`, `layout_make_slots(ids, nerd_ids?)`, `layout_sanitize(raw, i) -> t_layout`

## Uses
- `shared/ui_context.ts`: `t_view_view t_player_view`
- `shared/`: `t_layout t_slot t_layout_file t_sources`
- `ui/page`: `t_dom`
- `lib/`: `lib_clamp`

## Behaviours (one test each, tests/ui/layout/)
- **B1** `layout_defaults` has the 4 layouts mix, theory, groove, everything, and `layout_sanitize` returns what the old `sanitize` returned for the junk inputs of `tests/golden/ui_layout.test.ts` (`ui_layout_sanitize.json`).
- **B2** When a layout lists an id twice or an unknown id, then only the first known one stays; widths are limited to 0.3..4; `nerd` is kept only when truthy.
- **B3** `shown_ids` is the slots that are known, not nerd-only outside nerd mode, and not `chain` while Easy Effects has no active stack.
- **B4** `apply` moves each shown module into `#main` in slot order, parks the rest in `#parking`, toggles `.off`, and sets `flex-grow` = base weight of the mode (glance, nerd or full table) times the slot width times 3 at depth 2; the radar is always square.
- **B5** When a visualizer is picked that is already shown elsewhere, then the two slots trade ids; `add` removes an existing copy and inserts after the focus.
- **B6** When an edit is made, then `on_change` runs (the page re-applies and saves); `save` PUTs `{cur, layouts, sources}` after 300 ms of quiet. An edit that changes nothing (no neighbour to trade with, a bad index, the last slot) runs neither. `load` does not call `on_change`: the caller applies after it. `move_focused(focus, dir)` returns the new focus index.
- **B7** When `load` finds `layouts`, then each of the 4 is sanitised and missing ones fall back to the default; `cur` is limited to 0..3; the answer is returned so the caller can restore `sources`.

## Rules here
- FLOW-1: only this folder changes slots; `controls` asks through the edits.
- The width tables `GLANCE_W NERD_W FULL_W` are data (FLOW-4): keep them as tables in `layout_defs.ts`.

## Done when
- `npm run check:folder ui/layout` passes; `tests/golden/ui_layout.test.ts` passes with `subject_ui_layout.ts` pointed at the folder.
