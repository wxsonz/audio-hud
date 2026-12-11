// ui/layout: what fits. How the shown modules are dealt into lines, how many
// lines they need so that none is pushed off its line, and the room the
// square module may take in its line. Pure.
import { LINE_EASY_PX, LINES_MAX, MOD_MIN_PX } from "./layout_defs.ts";

/*
 * How many of `n` shown modules each line gets, in order: as even as they
 * go, the first lines one more (7 in 3 lines: 3 2 2). Never an empty line:
 * fewer modules than lines use fewer lines; no module still uses one line.
 */
export function layout_line_sizes(n: number, lines: number): number[]
{
	const used = Math.max(1, Math.min(lines, n));
	const base = Math.floor(n / used);

	return Array.from({ length: used }, (_, i) =>
		base + (i < n % used ? 1 : 0));
}

/* a line of #main: its length, the size of #main across the lines, the
 * least a module takes along it and what it takes to read well */
export type t_line_room =
{
	along: number;
	across: number;
	min_px: number;
	easy_px: number;
};

/*
 * The lines to deal `n` shown modules into: the layout's own (`set`), or the
 * fewest above it in which the fullest line gives each module `easy_px`;
 * a line more is not taken for ease when the lines would then be under
 * LINE_EASY_PX across, only when the modules do not fit at `min_px` at all.
 * `set` when the size is not known yet (0).
 */
export function layout_lines_needed(
	n: number, set: number, room: t_line_room): number
{
	/* 1. no size yet: the layout's own */
	let lines = set;

	if (room.along <= 0)
		return set;
	/* 2. a line more while the fullest is crowded and may be split */
	for (; lines < LINES_MAX; lines++)
	{
		const each = room.along / Math.max(...layout_line_sizes(n, lines));
		const low = room.across / (lines + 1) < LINE_EASY_PX;

		if (each >= room.easy_px || (each >= room.min_px && low))
			break;
	}
	return lines;
}

/*
 * The side of the square module when its line is crowded: what the others
 * of its line (`others` of them) leave at their least size, never under the
 * least size itself and never over `px`, the side it would have alone.
 */
export function layout_square_room(
	px: number, others: number, along: number, min_px = MOD_MIN_PX): number
{
	if (along <= 0)
		return px;
	return Math.round(Math.max(min_px, Math.min(px, along - others * min_px)));
}
