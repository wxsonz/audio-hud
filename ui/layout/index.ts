// ui/layout: the modules, the four layouts, their edits and their file.
// Contract: CONTRACT.md.
export
{
	layout_create, layout_is_vertical, layout_square_px,
} from "./layout.ts";
export
{
	layout_line_sizes, layout_lines_needed, layout_square_room,
} from "./layout_fit.ts";
export type
{
	t_layout_deps, t_layout_ui, t_mod_def, t_stack,
} from "./layout.ts";
export
{
	layout_defaults, layout_make_slots, layout_sanitize,
} from "./layout_file.ts";
export { GRID, GRID_MIN } from "./layout_grid.ts";
export type { t_cells, t_side } from "./layout_grid.ts";
export type { t_arrange_op } from "./layout_board.ts";
export { glide_box, glide_from, GLIDE_MS } from "./layout_glide.ts";
