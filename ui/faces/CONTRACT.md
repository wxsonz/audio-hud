# CONTRACT: ui/faces/

## Job
Arrange each tile's numbers (its face) to fit the tile: choose the mode, the columns and the font size, and write them.

## Owns
- `faces.ts` (modes, plans, DOM writes), `faces_pack.ts` (pure packing), `faces_cells.ts` (cell builders); the per-tile plan cache

## Publishes (others may use this, and only this)
- `faces_create(deps) -> t_faces`: `deps = { view, tiles: Record<string, t_tile_dom>, extra_ids, request_layout }`; `t_faces.layout(id, cells)`, `t_faces.arr_mode(id) -> "" | num | stack | side`, `t_faces.carries_values(id) -> boolean`
- `face_cell(k, v, u?, p?) -> t_cell` (old `C`), `face_flag(h, p?) -> t_cell` (old `Fl`), `face_visible_length(html) -> number` (old `vlen`)
- `face_cols_width(lens, c)`, `face_pack_fill(lens, w, h)`, `face_pack_rows(lens, w, px)`, `face_plan(input: t_plan_input) -> t_plan`: pure; `input` = `{ id, mode, prios, lens, w, h, key }`

## Uses
- `shared/ui_context.ts`: `t_view_view`
- `shared/`: `t_cell`
- `ui/page`: `t_tile_dom`, `page_set_html` (writes the cells only when they changed)
- `lib/`: `lib_clamp`

## Behaviours (one test each, tests/ui/faces/)
- **B1** The pure packing functions return what the old `colsW packFill packRows plan` returned for the inputs of `tests/golden/ui_faces.test.ts` (keys `ui_faces_packing.json`).
- **B2** `face_cell` and `face_flag` build what the old `C` and `Fl` built; `face_visible_length` what `vlen` returned (`ui_faces_cells.json`).
- **B3** `arr_mode`: nerd-only tiles (`track`, `chain`) are `side` for track and `stack` for chain in nerd mode, else ""; depth 2 is `side`; depth 1 or nerd level 1 is `num`; nerd level 2 is `side` for round tiles (`harm`, `neck`) and `stack` for the rest; otherwise "".
- **B4** When the mode is "" and the tile still has an arrangement, then the arrangement is removed (`data-arr`, inline styles) and a layout is requested.
- **B5** When the shape (mode, size, cell count) is the same and no value outgrew its slot, then the plan is reused and only the cells' HTML is rewritten if it changed (slots only grow).
- **B6** When a tile has no room (zero width or height), then nothing is written.

## Rules here
- The plan cache lives in the `t_faces` object. DOM only in `faces.ts`; `faces_pack.ts` and `faces_cells.ts` stay pure.

## Done when
- `npm run check:folder ui/faces` passes; `tests/golden/ui_faces.test.ts` passes with `subject_ui_faces.ts` pointed at the folder.
