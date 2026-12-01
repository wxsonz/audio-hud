// ui/faces: the cell builders every tile's face uses (old C and Fl).
// Moved from hud.ts lines 1032-1033.
import type { t_cell } from "../../shared/index.ts";

/* p: 0 printed on the picture, 1 headline, 2 detail, 3 deep */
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
