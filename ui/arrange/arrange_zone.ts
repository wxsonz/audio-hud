// ui/arrange: the pure answers of a pointer arrangement: which part of a
// module the pointer is on, where a carried module would land, the labels.
import type { t_grid_cell } from "../../shared/index.ts";
import type { t_side } from "../layout/index.ts";

/* a box on screen, css px */
export type t_box = { l: number; t: number; w: number; h: number };

/* the pointer on a module: the centre moves it, an edge resizes it */
export type t_zone = { kind: "move" } | { kind: "edge"; side: t_side };

/* where a carried module lands: trade with `target`, or take its `side` half */
export type t_drop =
	| { mode: "swap"; target: string }
	| { mode: "insert"; target: string; side: t_side };

/* the edge band: this many px, or a quarter of a small module */
export const EDGE_PX = 8;
/* the share of a target near its sides that splits it instead of swapping */
export const DROP_EDGE = 0.25;
/* a press becomes a drag after this many px */
export const DRAG_PX = 4;

const SIDE_WORDS: Record<t_side, string> =
	{ l: "left of", r: "right of", t: "above", b: "below" };

/* the side closest to (fx, fy) in a unit box, and how close */
function nearest(fx: number, fy: number): { side: t_side; d: number }
{
	const ds: [t_side, number][] =
		[["l", fx], ["r", 1 - fx], ["t", fy], ["b", 1 - fy]];

	ds.sort((a, b) => a[1] - b[1]);
	return { side: ds[0][0], d: ds[0][1] };
}

/*
 * Which part of `box` the pointer at (x, y) is on: an edge band, when that
 * edge can move (`inner` says which do: not the border of #main), else the
 * centre.
 */
export function zone_of(x: number, y: number, box: t_box,
	inner: Readonly<Record<t_side, boolean>>): t_zone
{
	/* 1. the distance to each side, in px */
	const ds: [t_side, number, number][] = [
		["l", x - box.l, box.w], ["r", box.l + box.w - x, box.w],
		["t", y - box.t, box.h], ["b", box.t + box.h - y, box.h],
	];

	/* 2. the closest movable edge within its band */
	ds.sort((a, b) => a[1] - b[1]);
	for (const [side, d, size] of ds)
	{
		if (inner[side] && d >= 0 && d <= Math.min(EDGE_PX, size / 4))
			return { kind: "edge", side };
	}
	return { kind: "move" };
}

/* the edges of `box` that are not on the border of `main` (2 px slack) */
export function inner_sides(box: t_box, main: t_box): Record<t_side, boolean>
{
	return {
		l: box.l > main.l + 2,
		r: box.l + box.w < main.l + main.w - 2,
		t: box.t > main.t + 2,
		b: box.t + box.h < main.t + main.h - 2,
	};
}

/*
 * Where the module `held` lands with the pointer at (ux, uy) in grid
 * units, among the cells as they were when it was picked up: the centre of
 * another module trades places, a band along its sides takes that half.
 * null over its own place or nothing.
 */
export function drop_of(ux: number, uy: number,
	cells: Readonly<Record<string, t_grid_cell>>, held: string): t_drop | null
{
	/* 1. the cell under the point */
	for (const [id, c] of Object.entries(cells))
	{
		const fx = (ux - c.x) / c.w;
		const fy = (uy - c.y) / c.h;

		if (fx < 0 || fx >= 1 || fy < 0 || fy >= 1)
			continue;
		if (id === held)
			return null;
		/* 2. near a side: split; in the middle: trade */
		const near = nearest(fx, fy);

		if (near.d < DROP_EDGE)
			return { mode: "insert", target: id, side: near.side };
		return { mode: "swap", target: id };
	}
	return null;
}

/* a key that changes exactly when the landing changes */
export function drop_key(d: t_drop | null): string
{
	if (!d)
		return "";
	return d.mode === "swap" ? `swap:${d.target}`
		: `insert:${d.target}:${d.side}`;
}

/* the label of a landing, with module titles */
export function drop_label(
	d: t_drop | null, title: string, target_title: string): string
{
	if (!d)
		return `${title} · drop on a module: centre swaps, edge splits`;
	if (d.mode === "swap")
		return `${title} ⇄ ${target_title}`;
	return `${title} → ${SIDE_WORDS[d.side]} ${target_title}`;
}

/* the label of a size: units of the 24 each way */
export function size_label(title: string, c: t_grid_cell | undefined): string
{
	if (!c)
		return title;
	return `${title} · ${c.w} × ${c.h} of 24`;
}
