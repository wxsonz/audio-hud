// ui/layout: the modules, the four layouts, their edits and their file.
// Contract: CONTRACT.md.
export
{
	layout_create, layout_is_vertical, layout_line_sizes, layout_square_px,
} from "./layout.ts";
export type
{
	t_layout_deps, t_layout_ui, t_mod_def, t_stack,
} from "./layout.ts";
export
{
	layout_defaults, layout_make_slots, layout_sanitize,
} from "./layout_file.ts";
