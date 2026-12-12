# CONTRACT: ui/layout/

## Job
Own the modules and the four layouts: which visualizers show, in what order, size, direction (side by side or top to bottom) and lines (1..4 rows or columns), or their cells on the hand-arranged board (decision 012); how every change glides; how they are saved.

## Owns
- `layout.ts` (slots, shown ids, apply to the DOM), `layout_edit.ts` (move, swap, add, remove, width), `layout_file.ts` (defaults, sanitize, load, save), `layout_defs.ts` (the module table), `layout_fit.ts` (pure: the dealing, the lines needed, the square's room), `layout_grid.ts` (pure board math), `layout_board.ts` (cells on slots, freeze, CSS grid, the radar's box in its cell: `board_square_px`, `board_box_px`, internal), `layout_glide.ts` (FLIP); the slots, the current layout index, the held module

## Publishes (others may use this, and only this)
- `layout_create(deps) -> t_layout_ui`: `deps = { dom, view, player, fetch_json, put_json, get_sources, queue_layout, on_change, set_timer, clear_timer }` (the timer of the debounced save)
- `t_layout_ui.shown_ids() -> string[]`, `slots()`, `cur()`, `names()`, `defs() -> t_mod_def[]`, `def(id)`, `vertical() -> boolean` (the current layout stacks top to bottom now), `stack() -> t_stack` (its setting: `auto`, `side` or `vertical`), `lines() -> number` (its lines, 1..4)
- `t_layout_ui.apply()`: reorder the module elements, show or hide, deal the shown modules into the lines of `#main`, set flex-grow from the width tables, toggle `#main.vertical`; `fit()` (on every resize): decide the auto direction again and size the square module (the radar; longer with its map, B13) from the size of `#main` and the lines in use; `t_layout_ui.load() -> Promise<t_layout_file | null>`; `save()` (debounced 300 ms)
- edits: `switch_to(i)`, `move_focused(dir)`, `move_slot(id, target, after)`, `choose(mode, at, id)`, `remove_at(i)`, `scale_width(i, factor)`, `toggle_nerd_only(i)`, `cycle_stack()`, `cycle_lines()`, `reset_current()`
- board: `grid_on()`, `cells()` (shown cells, frame on screen), `freeze()`, `snapshot()`, `restore(layout)`, `arrange(op)` (swap, insert, resize; sides on screen), `hold(id)`, `overlay(on, ghost?)`, `flash_grid()`; `GRID GRID_MIN`, `glide_box glide_from GLIDE_MS`, types `t_cells t_side t_arrange_op`
- pure: `layout_defaults() -> t_layout[]`, `layout_make_slots(ids, nerd_ids?)`, `layout_sanitize(raw, i) -> t_layout`, `layout_is_vertical(setting, w, h) -> boolean`, `layout_line_sizes(n, lines) -> number[]`, `layout_lines_needed(n, set, room) -> number`, `layout_square_room(px, others, along, min_px?) -> number`, `layout_square_px(vertical, w, h, lines?) -> number`

## Uses
- `shared/ui_context.ts`: `t_view_view t_player_view`
- `shared/`: `t_layout t_slot t_layout_file t_sources RADAR_MAP_SHARE`
- `ui/page`: `t_dom` (`grid_overlay`, `grid_ghost` too)
- `lib/`: `lib_clamp`

## Behaviours (one test each, tests/ui/layout/)
- **B1** `layout_defaults` has the 4 layouts mix, theory, groove, everything, and `layout_sanitize` returns what the old `sanitize` returned for the junk inputs of `tests/golden/ui_layout.test.ts` (`ui_layout_sanitize.json`).
- **B2** When a layout lists an id twice or an unknown id, then only the first known one stays; widths are limited to 0.3..4; `nerd` is kept only when truthy, the layout's `vertical` only when a boolean (anything else is auto), its `lines` only when a whole number 2..4 (`LINES_MAX`, the line elements of `index.html`).
- **B3** `shown_ids` is the slots that are known, not nerd-only outside nerd mode, and not `chain` while Easy Effects has no active stack.
- **B4** `apply` moves each shown module into the lines of `#main` in slot order (B9), parks the rest in `#parking`, toggles `.off`, and sets `flex-grow` = base weight of the mode (glance, nerd or full table) times the slot width times 3 at depth 2; the radar is always square (longer with its map, B13). `#main` has the class `vertical` exactly when `vertical()`.
- **B5** When a visualizer is picked that is already shown elsewhere, then the two slots trade ids; `add` removes an existing copy and inserts after the focus.
- **B6** When an edit is made, then `on_change` runs (the page re-applies and saves); `save` PUTs `{cur, layouts, sources}` after 300 ms of quiet. An edit that changes nothing (no neighbour to trade with, a bad index, the last slot) runs neither. `load` does not call `on_change`: the caller applies after it. `move_focused(focus, dir)` returns the new focus index.
- **B7** When `load` finds `layouts`, then each of the 4 is sanitised and missing ones fall back to the default; `cur` is limited to 0..3; the answer is returned so the caller can restore `sources`.
- **B8** The direction is auto by default: `layout_is_vertical(undefined, w, h)` is true exactly when `#main` is taller than wide (`h > w`); a saved `true` or `false` wins over the shape. `cycle_stack` steps the current layout only (the other three keep theirs) auto, side, vertical, auto and is an edit (B6); `reset_current` brings back auto. `fit` toggles `#main.vertical` when a resize crosses the square shape in auto. `layout_square_px` gives the side of the square module: the cross size of one line (the height of `#main` over the lines side by side, its width over the lines when vertical), never more than half the length of the line (`SQUARE_MAX_SHARE`); `fit` writes that side as the width and height of the radar element, only when it changed.
- **B10** Board: a layout whose slots all carry cells tiling the 24 x 24 board is drawn on the CSS grid of `#main` (`.grid`, each shown module's `grid-area`, transposed when vertical); `layout_sanitize` keeps cells only then. `freeze` turns the dealt lines on screen into cells (hidden slots in the far half of the shown one before them). On a board: swap, insert and resize keep it tiled, every module at least `GRID_MIN`; a hidden slot's hole is filled by its neighbours for drawing only; H/L trade cells in reading order; `< >` move the right edge 2 units; `x` lets the neighbours take the place; add splits the focused cell; `g` and `R` deal again.
- **B11** Every `apply` glides each module that moved or resized from its old box (an `animate` of a transform; one that was hidden fades in), except the held one.
- **B9** `cycle_lines` steps the current layout's lines 1, 2, 3, 4, 1 and is an edit (B6); 1 is saved as no `lines` field. `layout_line_sizes(n, lines)` deals `n` shown modules as evenly as they go, the first lines one more (7 in 3: 3 2 2; 12 in 3: 4 4 4), and never makes an empty line (2 in 4: 1 1). `apply` puts each line's share into `#line0`.. in slot order; a hidden slot (nerd-only, chain) goes into the line it would be in; the unused line elements get `.off`.
- **B12** The lines in use are the layout's own or more (`layout_lines_needed`): side by side a module needs 137 px along its line (`MOD_MIN_PX`, the tile's least width in `style.css`) and reads well from 170 (`MOD_EASY_PX`); while the fullest line gives less than 170 each, one more line is used as long as the lines stay 180 px high (`LINE_EASY_PX`), and under 137 each regardless (before: 13 modules in one line of 1920 px pushed the last off the page). Top to bottom the least is 49 px and there is no easier size. `fit` deals again when the size of `#main` changes the answer. The square module gives way first: its side is at most what the others of its line leave at 137 each, at least 137 (`layout_square_room`). The setting (`lines()`, the `g` key) is not changed by this.
- **B13** With the radar's left–right map on (`view.radar_map()`), `fit` makes its box longer by `RADAR_MAP_SHARE` along the free direction of its line: top to bottom the width is the side and the height 1.5 sides, side by side the width 1.5 sides and the height the side; the long side is limited by `layout_square_room` (B12) and the side is the long side / 1.5. On the board the radar fills its whole cell (1 px border off). Off: the square of B8, B12 and the board.

## Rules here
- FLOW-1: only this folder changes slots; `controls` asks through the edits.
- The width tables `GLANCE_W NERD_W FULL_W` and `SQUARE_MAX_SHARE` are data (FLOW-4): keep them in `layout_defs.ts`. The same weights size a module along its line in both directions; the lines share `#main` equally; the CSS (`#main.vertical`) turns the rows into columns.

## Done when
- `npm run check:folder ui/layout` passes; `tests/golden/ui_layout.test.ts` passes with `subject_ui_layout.ts` pointed at the folder.
