// ui/layout: the modules, the four layouts, their edits and their file.
// Moved from hud.ts lines 1562-1672, 1754-1772 (moveSlot only). Contract:
// CONTRACT.md.
export { layout_create } from "./layout.ts";
export type { t_layout_deps, t_layout_ui, t_mod_def } from "./layout.ts";
export
{
	layout_defaults, layout_make_slots, layout_sanitize,
} from "./layout_file.ts";
