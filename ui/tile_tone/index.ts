// ui/tile_tone: the tone and balance tiles. Contract: CONTRACT.md.
// Moved from hud.ts lines 698-745, 747-773, 994-1004, 1069-1084, 1484-1493.
import type { t_tile } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { tile_tone_bal_make } from "./tile_balance.ts";
import { tile_tone_make } from "./tile_tone.ts";

export function tile_tone_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	return [
		tile_tone_make(deps_for("tone")),
		tile_tone_bal_make(deps_for("bal")),
	];
}
