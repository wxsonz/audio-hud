// ui/arrange: arranging the modules with the pointer. Contract: CONTRACT.md.
export { arrange_create } from "./arrange.ts";
export type { t_arrange, t_arrange_deps } from "./arrange.ts";
export
{
	DRAG_PX, DROP_EDGE, EDGE_PX, drop_key, drop_label, drop_of, inner_sides,
	size_label, zone_of,
} from "./arrange_zone.ts";
export type { t_box, t_drop, t_zone } from "./arrange_zone.ts";
