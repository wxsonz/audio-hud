// ui/faces: arrange each tile's numbers to fit the tile.
// Moved from hud.ts lines 1032-1037, 1315-1413. Contract: CONTRACT.md.
import type { t_cell } from "../../shared/index.ts";
import type { t_view_view } from "../../shared/ui_context.ts";
import type { t_tile_dom } from "../page/index.ts";

export type t_pack_rows = { cols: number; rows: number };

export type t_plan_input =
{
	id: string;
	mode: string;
	prios: number[];
	lens: number[];
	w: number;
	h: number;
	key: string;
};

export type t_plan =
{
	key: string;
	mode: string;
	lens: number[];
	shown: number[];
	cols: number;
	px: number;
	pic: number[];
	face: number[];
};

export type t_faces_deps =
{
	view: t_view_view;
	tiles: Record<string, t_tile_dom>;
	/* ids of the nerd-only tiles: track, chain */
	extra_ids: readonly string[];
	request_layout: () => void;
};

export type t_faces =
{
	layout: (id: string, cells: t_cell[]) => void;
	arr_mode: (id: string) => string;
	carries_values: (id: string) => boolean;
};

export function faces_create(deps: t_faces_deps): t_faces
{
	throw new Error("not built yet");
}

export function face_cell(
	k: string, v: string, u = "", p = 2): t_cell
{
	const unit = u ? `<i> ${u}</i>` : "";

	return { h: `<i>${k}</i> ${v}${unit}`, p };
}

export function face_flag(h: string, p = 1): t_cell
{
	return { h, p };
}

export function face_visible_length(html: string): number
{
	throw new Error("not built yet");
}

export function face_cols_width(lens: number[], c: number): number
{
	throw new Error("not built yet");
}

export function face_pack_fill(
	lens: number[], w: number, h: number): { cols: number; px: number }
{
	throw new Error("not built yet");
}

export function face_pack_rows(
	lens: number[], w: number, px: number): t_pack_rows | null
{
	throw new Error("not built yet");
}

export function face_plan(input: t_plan_input): t_plan
{
	throw new Error("not built yet");
}
