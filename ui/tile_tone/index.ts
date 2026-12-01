// ui/tile_tone: the tone and balance tiles. Contract: CONTRACT.md.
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
