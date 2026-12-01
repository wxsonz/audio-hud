// ui/tile_rhythm: the rhythm and necklace tiles.
// Moved from hud.ts lines 632-687, 1266-1313, 990-993, 1021-1022, 1053-1068,
// 1151-1159, 1475-1483, 1526-1536. Contract: CONTRACT.md.
import type { t_tile } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { tile_rhythm_make } from "./tile_rhythm.ts";
import { tile_neck_make } from "./tile_neck.ts";

export function tile_rhythm_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	return [
		tile_rhythm_make(deps_for("rhythm")),
		tile_neck_make(deps_for("neck")),
	];
}
