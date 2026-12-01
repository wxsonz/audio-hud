// ui/tile_loudness: the loudness tile.
// Moved from hud.ts lines 573-630 (`LOUD_LO LOUD_HI histAt drawLoud`),
// 986-989 (loud view), 1040-1052 (`faceLoud`), 1470-1474 (readout). Contract:
// CONTRACT.md.
import type { t_tile } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";

export function tile_loudness_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	throw new Error("not built yet");
}
