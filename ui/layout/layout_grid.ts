// ui/layout: the grid of a hand-arranged layout (decision 012). Pure: cells in
// grid units on a GRID x GRID board, in the side-by-side frame; a vertical
// layout shows them transposed. Every edit keeps the board tiled: no overlap,
// no gap (a hole a module leaves is taken by its neighbours on one side).
import type { t_grid_cell } from "../../shared/index.ts";

/* the board is GRID units each way; a module is never under GRID_MIN */
export const GRID = 24;
export const GRID_MIN = 2;

export type t_cells = Record<string, t_grid_cell>;

/* a side of a cell: left, right, top, bottom */
export type t_side = "l" | "r" | "t" | "b";

/* the two axes: a side moves the x or the y edges */
const AXIS: Record<t_side, { pos: "x" | "y"; len: "w" | "h" }> = {
	l: { pos: "x", len: "w" }, r: { pos: "x", len: "w" },
	t: { pos: "y", len: "h" }, b: { pos: "y", len: "h" },
};
const CROSS = { x: "y", y: "x", w: "h", h: "w" } as const;

export function grid_transpose(c: t_grid_cell): t_grid_cell
{
	return { x: c.y, y: c.x, w: c.h, h: c.w };
}

export function grid_transpose_side(s: t_side): t_side
{
	return ({ l: "t", r: "b", t: "l", b: "r" } as const)[s];
}

export function grid_copy(cells: t_cells): t_cells
{
	return Object.fromEntries(
		Object.entries(cells).map(([id, c]) => [id, { ...c }]));
}

/* whole units inside the board, at least 1 */
function cell_ok(c: t_grid_cell): boolean
{
	const ints = [c.x, c.y, c.w, c.h].every(Number.isInteger);

	return ints && c.x >= 0 && c.y >= 0 && c.w >= 1 && c.h >= 1
		&& c.x + c.w <= GRID && c.y + c.h <= GRID;
}

/* the cells cover the board exactly once */
export function grid_valid(cells: t_cells): boolean
{
	/* 1. each cell on the board, then every unit counted once */
	const seen = new Uint8Array(GRID * GRID);
	const list = Object.values(cells);

	if (!list.length || !list.every(cell_ok))
		return false;
	for (const c of list)
	{
		for (let y = c.y; y < c.y + c.h; y++)
		{
			for (let x = c.x; x < c.x + c.w; x++)
			{
				if (seen[y * GRID + x])
					return false;
				seen[y * GRID + x] = 1;
			}
		}
	}
	return seen.every((v) => v === 1);
}

/*
 * The neighbours that can take the hole on `side`: every cell touching that
 * side lies within it and together they span it. null when they do not.
 */
function hole_takers(
	cells: t_cells, hole: t_grid_cell, side: t_side): string[] | null
{
	/* 1. the cells whose far edge touches this side of the hole */
	const { pos, len } = AXIS[side];
	const cpos = CROSS[pos];
	const clen = CROSS[len];
	const lo = hole[cpos];
	const hi = hole[cpos] + hole[clen];
	const ids: string[] = [];
	let span = 0;

	for (const [id, c] of Object.entries(cells))
	{
		const touch = side === "l" || side === "t"
			? c[pos] + c[len] === hole[pos]
			: c[pos] === hole[pos] + hole[len];
		const overlap = c[cpos] < hi && c[cpos] + c[clen] > lo;

		if (!touch || !overlap)
			continue;
		/* 2. one sticking out past the hole cannot grow into it */
		if (c[cpos] < lo || c[cpos] + c[clen] > hi)
			return null;
		ids.push(id);
		span += c[clen];
	}
	return ids.length && span === hi - lo ? ids : null;
}

/*
 * The hole `hole` taken by the neighbours of one side: the side with the
 * fewest takers (one exact neighbour first), then left, top, right, bottom.
 * null when no side fits; the cells are not changed.
 */
export function grid_fill(cells: t_cells, hole: t_grid_cell): t_cells | null
{
	/* 1. the best side */
	let best: { side: t_side; ids: string[] } | null = null;

	for (const side of ["l", "t", "r", "b"] as const)
	{
		const ids = hole_takers(cells, hole, side);

		if (ids && (!best || ids.length < best.ids.length))
			best = { side, ids };
	}
	if (!best)
		return null;

	/* 2. they grow across it */
	const out = grid_copy(cells);
	const { pos, len } = AXIS[best.side];

	for (const id of best.ids)
	{
		if (best.side === "r" || best.side === "b")
			out[id][pos] = hole[pos];
		out[id][len] += hole[len];
	}
	return out;
}

/*
 * What shows: the cells of the shown ids, each hidden one's hole taken by
 * its neighbours (in the order of `ids`). A hole nobody fits stays empty.
 */
export function grid_shown(
	cells: t_cells, ids: readonly string[], shown: ReadonlySet<string>): t_cells
{
	let out = grid_copy(cells);

	for (const id of ids)
	{
		if (shown.has(id) || !out[id])
			continue;
		const hole = out[id];

		delete out[id];
		out = grid_fill(out, hole) ?? out;
	}
	return out;
}

/* `id` taken off the board, its hole filled; null when no side fits */
export function grid_remove(cells: t_cells, id: string): t_cells | null
{
	const rest = grid_copy(cells);
	const hole = rest[id];

	if (!hole)
		return null;
	delete rest[id];
	return grid_fill(rest, hole);
}

/* the two modules trade places */
export function grid_swap(cells: t_cells, a: string, b: string): t_cells | null
{
	if (!cells[a] || !cells[b] || a === b)
		return null;
	const out = grid_copy(cells);

	[out[a], out[b]] = [out[b], out[a]];
	return out;
}

/* `target` split in two along the axis of `side`; `id` takes that side */
function split(
	cells: t_cells, id: string, target: string, side: t_side): t_cells | null
{
	/* 1. both halves keep GRID_MIN */
	const t = cells[target];
	const { pos, len } = AXIS[side];

	if (!t || t[len] < 2 * GRID_MIN)
		return null;

	/* 2. the first half to the left or top, `id` on its side */
	const first = Math.floor(t[len] / 2);
	const a = { ...t, [len]: first };
	const b = { ...t, [pos]: t[pos] + first, [len]: t[len] - first };
	const out = grid_copy(cells);
	const mine = side === "l" || side === "t";

	out[id] = mine ? a : b;
	out[target] = mine ? b : a;
	return out;
}

/* `id` leaves its place (filled by its neighbours) and takes the `side`
	half of `target` */
export function grid_insert(
	cells: t_cells, id: string, target: string, side: t_side): t_cells | null
{
	if (id === target)
		return null;
	const rest = grid_remove(cells, id);

	return rest && split(rest, id, target, side);
}

/*
 * A new `id` takes half of `at`, split across its longer side on screen
 * (`aspect` = the board's width over its height in px); the largest module
 * when `at` is too small. null when nothing can be split.
 */
export function grid_add(
	cells: t_cells, id: string, at: string, aspect: number): t_cells | null
{
	/* 1. the one to split: `at`, else the largest */
	const by_size = Object.keys(cells).sort((a, b) =>
		cells[b].w * cells[b].h - cells[a].w * cells[a].h);
	const order = cells[at] ? [at, ...by_size] : by_size;

	/* 2. across its longer side on screen, else the other */
	for (const t of order)
	{
		const c = cells[t];
		const wide = c.w * aspect >= c.h;
		const sides: t_side[] = wide ? ["r", "b"] : ["b", "r"];

		for (const s of sides)
		{
			const out = split(cells, id, t, s);

			if (out)
				return out;
		}
	}
	return null;
}

/* one straight edge of the board: its line, the modules before and after
	it along it, and the axis it moves on */
type t_edge =
{
	e: number;
	before: string[];
	after: string[];
	pos: "x" | "y";
	len: "w" | "h";
};

/*
 * The edge on `side` of `id`: the whole straight stretch it belongs to
 * (every module on either side of that line along it). null at the
 * board's border.
 */
function edge_of(cells: t_cells, id: string, side: t_side): t_edge | null
{
	/* 1. the line */
	const c = cells[id];

	if (!c)
		return null;
	const { pos, len } = AXIS[side];
	const cpos = CROSS[pos];
	const clen = CROSS[len];
	const e = side === "l" || side === "t" ? c[pos] : c[pos] + c[len];

	if (e <= 0 || e >= GRID)
		return null;

	/* 2. grow the stretch until no module along the line sticks out */
	let lo = c[cpos];
	let hi = c[cpos] + c[clen];
	const out: t_edge = { e, before: [], after: [], pos, len };

	for (let grew = true; grew;)
	{
		out.before = [];
		out.after = [];
		for (const [k, o] of Object.entries(cells))
		{
			if (o[cpos] >= hi || o[cpos] + o[clen] <= lo)
				continue;
			if (o[pos] + o[len] === e)
				out.before.push(k);
			else if (o[pos] === e)
				out.after.push(k);
		}
		const all = [...out.before, ...out.after].map((k) => cells[k]);
		const nlo = Math.min(lo, ...all.map((o) => o[cpos]));
		const nhi = Math.max(hi, ...all.map((o) => o[cpos] + o[clen]));

		grew = nlo < lo || nhi > hi;
		lo = nlo;
		hi = nhi;
	}
	return out;
}

/* the least a module may shrink to: GRID_MIN, or what it has if less */
function least(c: t_grid_cell, len: "w" | "h"): number
{
	return Math.min(GRID_MIN, c[len]);
}

/*
 * The edge on `side` of `id` moved to `to` (units), as far as every module
 * on both sides keeps GRID_MIN. null when it is the board's border or
 * nothing moves.
 */
export function grid_resize(
	cells: t_cells, id: string, side: t_side, to: number): t_cells | null
{
	/* 1. the edge and how far it may go */
	const ed = edge_of(cells, id, side);

	if (!ed)
		return null;
	const { e, before, after, pos, len } = ed;
	const min_to = Math.max(
		...before.map((k) => cells[k][pos] + least(cells[k], len)));
	const max_to = Math.min(...after.map((k) =>
		cells[k][pos] + cells[k][len] - least(cells[k], len)));
	const at = Math.max(min_to, Math.min(max_to, Math.round(to)));

	if (at === e || min_to > max_to)
		return null;

	/* 2. the modules before end at it, the ones after start at it */
	const out = grid_copy(cells);

	for (const k of before)
		out[k][len] = at - out[k][pos];
	for (const k of after)
	{
		out[k][len] += out[k][pos] - at;
		out[k][pos] = at;
	}
	return out;
}

/*
 * grid_resize that pushes: a module in the way at its least moves its own
 * far edge on first (and so on down the line), so the space comes from the
 * modules beyond it that have some.
 */
export function grid_push(cells: t_cells, id: string, side: t_side,
	to: number): t_cells | null
{
	return push(cells, { id, side, to: Math.round(to) }, 0);
}

/* one edge to move: whose, which side, to which unit */
type t_move = { id: string; side: t_side; to: number };

function push(cells: t_cells, mv: t_move, depth: number): t_cells | null
{
	/* 1. the edge; which way it goes, and which modules stand in the way */
	const ed = edge_of(cells, mv.id, mv.side);

	if (!ed || depth > GRID || mv.to === ed.e)
		return grid_resize(cells, mv.id, mv.side, mv.to);
	const { e, before, after, pos, len } = ed;
	const ahead = mv.to > e;
	const far: t_side = pos === "x" ? "r" : "b";
	const near: t_side = pos === "x" ? "l" : "t";
	const next = ahead ? far : near;
	let cur = cells;

	/* 2. each module in the way first moves its other edge */
	for (const k of ahead ? after : before)
	{
		const o = cur[k];
		const need = ahead ? mv.to + least(o, len) : mv.to - least(o, len);
		const other = ahead ? o[pos] + o[len] : o[pos];

		if (ahead ? other < need : other > need)
			cur = push(cur, { id: k, side: next, to: need }, depth + 1) ?? cur;
	}

	/* 3. then this edge, as far as it now goes */
	return grid_resize(cur, mv.id, mv.side, mv.to)
		?? (cur === cells ? null : cur);
}

/* `id` wider (delta > 0) or narrower along the axis of `side` ("r" for
	width, "b" for height): its far edge moves, or its near edge when the
	far one is the border */
export function grid_grow(
	cells: t_cells, id: string, side: "r" | "b", delta: number): t_cells | null
{
	const c = cells[id];

	if (!c)
		return null;
	const { pos, len } = AXIS[side];

	if (c[pos] + c[len] < GRID)
		return grid_push(cells, id, side, c[pos] + c[len] + delta);
	return grid_push(cells, id, side === "r" ? "l" : "t", c[pos] - delta);
}

/*
 * `total` units shared by `weights` in proportion (largest remainders),
 * then each raised to `min` (less when they do not fit, never under 1) from
 * the largest. null when
 * there are more weights than units.
 */
export function grid_split(
	weights: readonly number[], total: number, min: number): number[] | null
{
	/* 1. the floor every share gets */
	const n = weights.length;

	if (!n || n > total)
		return null;
	const floor = Math.max(1, Math.min(min, Math.floor(total / n)));
	const pos = weights.map((w) => Math.max(0, w));
	const ws = pos.some((w) => w > 0) ? pos : pos.map(() => 1);
	const sum = ws.reduce((a, w) => a + w, 0);

	/* 2. in proportion, whole units, the largest remainders first */
	const exact = ws.map((w) => w / sum * total);
	const out = exact.map(Math.floor);
	let left = total - out.reduce((a, b) => a + b, 0);
	const by_rem = exact.map((x, i) => [x - Math.floor(x), i])
		.sort((a, b) => b[0] - a[0]);

	for (let k = 0; left > 0; k = (k + 1) % n, left--)
		out[by_rem[k][1]]++;

	/* 3. one under the floor takes a unit from the largest */
	for (let i = 0; i < n; i++)
	{
		while (out[i] < floor)
		{
			const big = out.indexOf(Math.max(...out));

			out[big]--;
			out[i]++;
		}
	}
	return out;
}

/* the modules of one dealt line: ids in order and their px lengths */
export type t_line = { ids: string[]; lens: number[]; cross: number };

/*
 * The board from dealt lines (side-by-side frame): the lines share the 24
 * rows by their px heights, each line's modules share its 24 columns by
 * their px widths, everyone at least GRID_MIN when it fits. null when a
 * line has more modules than columns.
 */
export function grid_from_lines(lines: readonly t_line[]): t_cells | null
{
	/* 1. the rows of each line */
	const used = lines.filter((l) => l.ids.length);
	const rows = grid_split(used.map((l) => l.cross), GRID, GRID_MIN);

	if (!rows)
		return null;

	/* 2. the columns of each module of a line */
	const out: t_cells = {};
	let y = 0;

	for (const [k, line] of used.entries())
	{
		const cols = grid_split(line.lens, GRID, GRID_MIN);

		if (!cols)
			return null;
		let x = 0;

		line.ids.forEach((id, i) =>
		{
			out[id] = { x, y, w: cols[i], h: rows[k] };
			x += cols[i];
		});
		y += rows[k];
	}
	return grid_valid(out) ? out : null;
}

/*
 * The hidden ids put on a board of the shown ones: each takes the far half
 * (right or bottom) of the shown module before it in `ids` (the first
 * shown one when none), so hiding it again gives that half back. null when
 * one has nowhere to go.
 */
export function grid_place_hidden(
	cells: t_cells, ids: readonly string[], aspect: number): t_cells | null
{
	/* 1. the first shown one stands in for "before" at the start */
	let out = grid_copy(cells);
	let prev = ids.find((id) => cells[id]) ?? "";

	/* 2. each hidden one splits the last one placed before it */
	for (const id of ids)
	{
		if (out[id])
		{
			prev = id;
			continue;
		}
		const next = grid_add(out, id, prev, aspect);

		if (!next)
			return null;
		out = next;
	}
	return out;
}

/* the board's reading order: top to bottom, then left to right */
export function grid_order(cells: t_cells, ids: readonly string[]): string[]
{
	const key = (id: string): number =>
		cells[id] ? cells[id].y * GRID + cells[id].x : GRID * GRID;

	return [...ids].sort((a, b) => key(a) - key(b));
}
