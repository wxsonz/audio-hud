// ui/layout: a hand-arranged layout on the page (decision 012). The slots
// carry cells; these helpers read and write them, freeze the dealt lines into
// a board, and place the modules on the CSS grid of #main.
import type { t_grid_cell, t_slot } from "../../shared/index.ts";
import type { t_dom } from "../page/index.ts";
import type { t_cells, t_line, t_side } from "./layout_grid.ts";
import
{
	GRID, grid_add, grid_from_lines, grid_grow, grid_insert, grid_order,
	grid_place_hidden, grid_push, grid_remove, grid_shown, grid_swap,
	grid_transpose, grid_transpose_side,
} from "./layout_grid.ts";

/* an arrangement made with the pointer, in the frame shown on screen */
export type t_arrange_op =
	| { kind: "swap"; a: string; b: string }
	| { kind: "insert"; id: string; target: string; side: t_side }
	| { kind: "resize"; id: string; side: t_side; to: number };

/* every slot has a cell: the layout is arranged by hand */
export function board_on(slots: readonly t_slot[]): boolean
{
	return slots.length > 0 && slots.every((sl) => sl.cell);
}

export function board_cells(slots: readonly t_slot[]): t_cells
{
	const out: t_cells = {};

	for (const sl of slots)
	{
		if (sl.cell)
			out[sl.id] = { ...sl.cell };
	}
	return out;
}

/* the cells written back; the slots in the board's reading order */
export function board_write(slots: t_slot[], cells: t_cells): void
{
	for (const sl of slots)
		sl.cell = cells[sl.id];
	const order = grid_order(cells, slots.map((sl) => sl.id));
	const by_id = new Map(slots.map((sl) => [sl.id, sl]));

	const sorted = order.map((id) => by_id.get(id) as t_slot);

	slots.splice(0, slots.length, ...sorted);
}

/* back to dealt lines: no slot keeps a cell */
export function board_clear(slots: t_slot[]): void
{
	for (const sl of slots)
		delete sl.cell;
}

/* what shows, in the frame on screen: hidden holes filled, transposed when
	the layout stacks top to bottom */
export function board_shown(
	slots: readonly t_slot[], shown: readonly string[], vertical: boolean,
): t_cells
{
	const cells = grid_shown(
		board_cells(slots), slots.map((sl) => sl.id), new Set(shown));

	if (!vertical)
		return cells;
	return Object.fromEntries(Object.entries(cells).map(
		([id, c]) => [id, grid_transpose(c)]));
}

/* the CSS grid-area of a cell: row / column / row span / column span */
export function board_area(c: t_grid_cell): string
{
	return `${c.y + 1} / ${c.x + 1} / span ${c.h} / span ${c.w}`;
}

/*
 * The dealt lines on screen, side-by-side frame: per line its shown modules
 * in order with their px lengths along it, and its px size across.
 */
function lines_of(dom: t_dom, ids: readonly string[],
	el_of: (id: string) => HTMLElement, vertical: boolean): t_line[]
{
	/* 1. lengths along a line and across it, in the frame on screen */
	const along = (r: DOMRect): number => (vertical ? r.height : r.width);
	const across = (r: DOMRect): number => (vertical ? r.width : r.height);

	/* 2. each line: its shown modules in order */
	return dom.lines.map((line) =>
	{
		const mine = ids.filter((id) => el_of(id).parentElement === line);

		return {
			ids: mine,
			lens: mine.map((id) => along(el_of(id).getBoundingClientRect())),
			cross: across(line.getBoundingClientRect()),
		};
	});
}

/*
 * The dealt lines on screen made into a board: the shown modules in their
 * lines, sized by their share of it; each hidden one in the far half of the
 * shown one before it. false
 * (nothing changed) when it does not fit.
 */
export type t_screen =
{
	dom: t_dom;
	el_of: (id: string) => HTMLElement;
	vertical: boolean;
};

export function board_freeze(
	screen: t_screen, slots: t_slot[], shown: string[]): boolean
{
	/* 1. the board's shape in the side-by-side frame */
	const { dom, el_of, vertical } = screen;
	const aspect = board_aspect(dom, vertical);

	if (!shown.length)
		return false;

	/* 2. the shown ones from the screen, then the hidden ones */
	const seen = grid_from_lines(lines_of(dom, shown, el_of, vertical));
	const all = seen && grid_place_hidden(
		seen, slots.map((sl) => sl.id), aspect);

	if (!all)
		return false;
	board_write(slots, all);
	return true;
}

/* the board's width over its height in px, side-by-side frame */
export function board_aspect(dom: t_dom, vertical: boolean): number
{
	const w = Math.max(1, dom.main.clientWidth);
	const h = Math.max(1, dom.main.clientHeight);

	return vertical ? h / w : w / h;
}

/* one pointer arrangement on the board; false when it changes nothing */
export function board_arrange(
	slots: t_slot[], op: t_arrange_op, vertical: boolean): boolean
{
	/* 1. the op on the board, its sides in the side-by-side frame */
	const cells = board_cells(slots);
	const side = (s: t_side): t_side => (vertical ? grid_transpose_side(s) : s);
	let next: t_cells | null = null;

	if (op.kind === "swap")
		next = grid_swap(cells, op.a, op.b);
	else if (op.kind === "insert")
		next = grid_insert(cells, op.id, op.target, side(op.side));
	else
		next = grid_push(cells, op.id, side(op.side), op.to);
	/* 2. written back when it changed anything */
	if (!next)
		return false;
	board_write(slots, next);
	return true;
}

/* H / L on the board: trade places with the neighbour in reading order */
export function board_swap_visible(
	slots: t_slot[], vis: string[], focus: number, dir: number): boolean
{
	const a = vis[focus];
	const b = vis[focus + dir];
	const next = a && b ? grid_swap(board_cells(slots), a, b) : null;

	if (!next)
		return false;
	board_write(slots, next);
	return true;
}

/* < >: two units wider or narrower (taller or shorter when vertical: the
	same edge of the side-by-side board) */
export function board_scale(slots: t_slot[], i: number, factor: number): boolean
{
	const sl = slots[i];
	const next = sl && grid_grow(
		board_cells(slots), sl.id, "r", factor > 1 ? 2 : -2);

	if (!next)
		return false;
	board_write(slots, next);
	return true;
}

/* x: off the board, its neighbours take the place; false when none fits */
export function board_remove(slots: t_slot[], i: number): boolean
{
	const sl = slots[i];
	const next = sl && grid_remove(board_cells(slots), sl.id);

	if (!next || slots.length <= 1)
		return false;
	slots.splice(i, 1);
	board_write(slots, next);
	return true;
}

/* + add: `id` takes half of slot `at` (moved there when it is already on the
	board); false when nothing can be split */
export function board_add(
	slots: t_slot[], at: number, id: string, aspect: number): boolean
{
	/* 1. the board without `id` */
	const cells = board_cells(slots);
	const rest = cells[id] ? grid_remove(cells, id) : cells;
	const next = rest && grid_add(rest, id, slots[at]?.id ?? "", aspect);

	if (!next)
		return false;

	/* 2. the slot, new or kept */
	if (!slots.some((sl) => sl.id === id))
		slots.push({ id, w: 1 });
	board_write(slots, next);
	return true;
}

/* the radar's whole cell in css px, [w, h] (1px border off): with the
 * left-right map the module fills it */
export function board_box_px(
	c: t_grid_cell, mw: number, mh: number): [number, number]
{
	return [
		Math.max(0, Math.floor((c.w * mw) / GRID) - 1),
		Math.max(0, Math.floor((c.h * mh) / GRID) - 1),
	];
}

/* the side in css px of the square radar inside its cell (1px border off) */
export function board_square_px(c: t_grid_cell, mw: number, mh: number): number
{
	return Math.max(0, Math.floor(Math.min(c.w * mw, c.h * mh) / GRID) - 1);
}
