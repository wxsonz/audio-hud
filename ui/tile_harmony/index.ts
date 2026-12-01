// ui/tile_harmony: the harmony, chord-function and scale tiles.
// Moved from hud.ts lines 805-831, 1009-1012, 1017-1020, 1092-1100,
// 1130-1150, 1160-1264, 1499-1525. Contract: CONTRACT.md.
import type { t_tile } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { tile_circle_create } from "./tile_harmony.ts";
import { tile_functions_create } from "./tile_functions.ts";
import { tile_scale_create } from "./tile_scale.ts";

export { DEG, FUNC_NOTE, MODE_NOTE, PROG_APPROX, PROG_NOTE }
	from "./harmony_notes.ts";

/* the tile ids this folder owns, each with its own deps */
const TILE_IDS = ["harm", "func", "scale"];

export function tile_harmony_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	return [
		tile_circle_create(deps_for(TILE_IDS[0])),
		tile_functions_create(deps_for(TILE_IDS[1])),
		tile_scale_create(deps_for(TILE_IDS[2])),
	];
}
