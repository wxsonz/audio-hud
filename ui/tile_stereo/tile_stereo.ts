// ui/tile_stereo: the stereo width tile as one t_tile, and the list the page
// takes from tile_stereo_create. Contract: CONTRACT.md.
import type { t_tile } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { stereo_draw } from "./tile_stereo_draw.ts";
import {
	stereo_cells, stereo_readout, stereo_view,
} from "./tile_stereo_text.ts";

export function tile_stereo_make(deps: t_tile_deps): t_tile
{
	return {
		id: "stereo",
		speed: "fast",
		draw: () => stereo_draw(deps),
		view: stereo_view,
		cells: stereo_cells,
		readout: (x, y) => stereo_readout(deps, x, y),
	};
}

export function tile_stereo_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	return [tile_stereo_make(deps_for("stereo"))];
}
