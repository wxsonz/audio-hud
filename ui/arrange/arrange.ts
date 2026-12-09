// ui/arrange: arranging the modules with the pointer (decision 012). The
// centre of a module carries it (it keeps drawing while it follows the
// pointer); an edge resizes it along that edge. Every step is a layout edit,
// shown at once: the others glide, the grid and the landing cell show.
import type { t_layout, t_grid_cell } from "../../shared/index.ts";
import type { t_layout_ui, t_side } from "../layout/index.ts";
import { GRID, glide_box, glide_from } from "../layout/index.ts";
import type { t_box, t_drop } from "./arrange_zone.ts";
import
{
	DRAG_PX, drop_key, drop_label, drop_of, inner_sides, size_label, zone_of,
} from "./arrange_zone.ts";

export type t_arrange_deps =
{
	main: HTMLElement;
	layout: t_layout_ui;
	hover: {
		show: (text: string, x: number, y: number) => void;
		hide: () => void;
		pause: (on: boolean) => void;
	};
	/* the window's inner size, for the label's place */
	viewport: () => { w: number; h: number };
	/* run `fn` once after `ms` */
	later: (ms: number, fn: () => void) => void;
};

export type t_arrange =
{
	install: (win: Window) => void;
	/* a drag is going on */
	active: () => boolean;
};

/* a label stays this long after the drop */
const LABEL_MS = 1400;

/* one press on a module, until the pointer is let go */
type t_drag =
{
	kind: "move" | "resize";
	id: string;
	el: HTMLElement;
	side: t_side;
	pointer: number;
	x0: number;
	y0: number;
	/* past DRAG_PX: the layout is a board and the module is carried */
	live: boolean;
	/* the layout before the press (cancel), and once a board (each step) */
	before: t_layout | null;
	board: t_layout | null;
	/* the cells shown when it was picked up: where a drop lands */
	orig: Record<string, t_grid_cell>;
	/* the grab point inside the module, and its inline size before */
	dx: number;
	dy: number;
	style: { width: string; height: string };
	key: string;
	label: string;
	/* resizing: the edge's unit when it was lifted */
	e0: number;
};

type t_state = { drag: t_drag | null; marked: HTMLElement | null; seq: number };

const box_of = (el: HTMLElement): t_box => glide_box(el);

export function arrange_create(deps: t_arrange_deps): t_arrange
{
	const st: t_state = { drag: null, marked: null, seq: 0 };

	return {
		install: (win) => arrange_listen(deps, st, win),
		active: () => st.drag !== null && st.drag.live,
	};
}

/* the module under an event target, by its element */
function module_at(
	deps: t_arrange_deps, target: EventTarget | null): string
{
	const node = target as Node | null;
	const d = node && deps.layout.defs().find((m) => m.el.contains(node));

	return d ? d.id : "";
}

/* the label at the top middle; gone LABEL_MS after the last one unless
	`keep` (a drag still going) */
function say(deps: t_arrange_deps, st: t_state, text: string, keep: boolean)
	: void
{
	const n = ++st.seq;

	deps.hover.show(text, deps.viewport().w / 2, 40);
	if (keep)
		return;
	deps.later(LABEL_MS, () =>
	{
		if (n === st.seq)
			deps.hover.hide();
	});
}

/* the hover marks: a grab hand in the centre, the edge that would move */
function mark(deps: t_arrange_deps, st: t_state, e: PointerEvent): void
{
	/* 1. clear the last one */
	const id = module_at(deps, e.target);
	const el = id ? deps.layout.def(id)?.el ?? null : null;

	if (st.marked && st.marked !== el)
		st.marked.classList.remove("grab", "edge-l", "edge-r", "edge-t",
			"edge-b");
	st.marked = el;
	if (!el)
		return;

	/* 2. the zone under the pointer */
	const box = box_of(el);
	const z = zone_of(e.clientX, e.clientY, box,
		inner_sides(box, box_of(deps.main)));

	for (const s of ["l", "r", "t", "b"] as const)
		el.classList.toggle(`edge-${s}`, z.kind === "edge" && z.side === s);
	el.classList.toggle("grab", z.kind === "move");
}

/* a press on a module: remember it; it becomes a drag once it moves */
function press(deps: t_arrange_deps, st: t_state, e: PointerEvent): void
{
	/* 1. a plain left press on a module, none going on */
	const id = module_at(deps, e.target);
	const def = id ? deps.layout.def(id) : undefined;
	const mods = e.ctrlKey || e.altKey || e.metaKey || e.shiftKey;

	if (!def || e.button !== 0 || mods || st.drag)
		return;
	/* 2. its zone decides move or resize; the pointer is ours until let go */
	const box = box_of(def.el);
	const z = zone_of(e.clientX, e.clientY, box,
		inner_sides(box, box_of(deps.main)));

	st.drag = {
		kind: z.kind === "edge" ? "resize" : "move", id, el: def.el,
		side: z.kind === "edge" ? z.side : "r", pointer: e.pointerId,
		x0: e.clientX, y0: e.clientY, live: false, before: null, board: null,
		orig: {}, dx: e.clientX - box.l, dy: e.clientY - box.t,
		style: { width: def.el.style.width, height: def.el.style.height },
		key: "-", label: "", e0: 0,
	};
	deps.main.setPointerCapture(e.pointerId);
}

/*
 * Past DRAG_PX the press starts: the layout becomes a board (frozen from
 * the screen when it was dealt lines), the module is lifted.
 */
function lift(deps: t_arrange_deps, st: t_state, d: t_drag): boolean
{
	/* 1. the board, and the layout to go back to */
	d.before = deps.layout.snapshot();
	if (!deps.layout.freeze())
	{
		st.drag = null;
		return false;
	}
	d.board = deps.layout.snapshot();
	d.orig = deps.layout.cells();
	d.live = true;
	deps.hover.hide();
	deps.hover.pause(true);
	deps.layout.overlay(true, d.orig[d.id]);

	/* 2. resizing: the cursor of the axis; moving: the module follows */
	if (d.kind === "resize")
	{
		const x = d.side === "l" || d.side === "r";
		const c = d.orig[d.id];

		d.e0 = { l: c.x, r: c.x + c.w, t: c.y, b: c.y + c.h }[d.side];
		deps.main.classList.add(x ? "resizing-x" : "resizing-y");
		return true;
	}
	const box = box_of(d.el);

	d.dx = Math.min(d.dx, box.w);
	d.dy = Math.min(d.dy, box.h);
	d.el.classList.add("held");
	d.el.style.width = `${box.w}px`;
	d.el.style.height = `${box.h}px`;
	d.el.style.left = `${box.l}px`;
	d.el.style.top = `${box.t}px`;
	deps.main.classList.add("arranging");
	deps.layout.hold(d.id);
	return true;
}

/* the pointer in grid units of #main, in the frame on screen */
function units(deps: t_arrange_deps, e: PointerEvent): { x: number; y: number }
{
	const m = box_of(deps.main);

	return {
		x: (e.clientX - m.l) / Math.max(1, m.w) * GRID,
		y: (e.clientY - m.t) / Math.max(1, m.h) * GRID,
	};
}

/* carrying: the module follows; a new landing is shown at once */
function carry(deps: t_arrange_deps, st: t_state, d: t_drag, e: PointerEvent)
	: void
{
	/* 1. follow the pointer */
	d.el.style.left = `${e.clientX - d.dx}px`;
	d.el.style.top = `${e.clientY - d.dy}px`;

	/* 2. the landing under it; the layout changes only when that does */
	const u = units(deps, e);
	let drop: t_drop | null = drop_of(u.x, u.y, d.orig, d.id);
	const key = drop_key(drop);

	if (key === d.key || !d.board)
		return;
	d.key = key;
	deps.layout.restore(d.board);

	/* 3. a target too small to split is traded with instead */
	const split = drop?.mode === "insert" && deps.layout.arrange({
		kind: "insert", id: d.id, target: drop.target, side: drop.side,
	});

	if (drop && !split)
	{
		drop = { mode: "swap", target: drop.target };
		deps.layout.arrange({ kind: "swap", a: d.id, b: drop.target });
	}
	deps.layout.overlay(true, deps.layout.cells()[d.id]);
	const title = (id: string): string => deps.layout.def(id)?.title ?? id;

	d.label = drop_label(drop, title(d.id), drop ? title(drop.target) : "");
	say(deps, st, d.label, true);
}

/* resizing: the edge moves as many units as the pointer has (the board
	from a freeze may not sit where the dealt lines were) */
function stretch(
	deps: t_arrange_deps, st: t_state, d: t_drag, e: PointerEvent): void
{
	/* 1. the pointer's travel along the edge's axis, in units */
	const m = box_of(deps.main);
	const x = d.side === "l" || d.side === "r";
	const moved = x ? (e.clientX - d.x0) / Math.max(1, m.w)
		: (e.clientY - d.y0) / Math.max(1, m.h);
	const to = d.e0 + Math.round(moved * GRID);
	const key = String(to);

	if (key === d.key || !d.board)
		return;

	/* 2. from the board at the press, so a move back undoes it */
	d.key = key;
	deps.layout.restore(d.board);
	deps.layout.arrange({ kind: "resize", id: d.id, side: d.side, to });
	const c = deps.layout.cells()[d.id];

	deps.layout.overlay(true, c);
	d.label = size_label(deps.layout.def(d.id)?.title ?? d.id, c);
	say(deps, st, d.label, true);
}

function move(deps: t_arrange_deps, st: t_state, e: PointerEvent): void
{
	/* 1. no press: only the hover marks */
	const d = st.drag;

	if (!d)
	{
		mark(deps, st, e);
		return;
	}
	if (e.pointerId !== d.pointer)
		return;

	/* 2. lifted once past DRAG_PX, then carried or stretched */
	const far = Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= DRAG_PX;

	if (!d.live && (!far || !lift(deps, st, d)))
		return;
	if (d.kind === "move")
		carry(deps, st, d, e);
	else
		stretch(deps, st, d, e);
}

/*
 * The end of a press: kept (let go) or undone (Escape, a lost pointer). A
 * carried module glides from where it was let go into its cell.
 */
function finish(deps: t_arrange_deps, st: t_state, keep: boolean): void
{
	/* 1. a press that never moved is a click */
	const d = st.drag;

	st.drag = null;
	if (!d || !d.live)
		return;

	/* 2. put the module down where its cell is */
	if (d.kind === "move")
	{
		const from = box_of(d.el);

		d.el.classList.remove("held");
		d.el.style.left = "";
		d.el.style.top = "";
		d.el.style.width = d.style.width;
		d.el.style.height = d.style.height;
		deps.layout.hold("");
		glide_from(d.el, from);
	}

	/* 3. nothing changed or undone: back to the layout before the press */
	if ((!keep || d.key === "" || d.key === "-") && d.before)
		deps.layout.restore(d.before);
	deps.main.classList.remove("arranging", "resizing-x", "resizing-y");
	deps.layout.overlay(false, null);
	deps.hover.pause(false);
	if (keep && d.label && d.key !== "")
		say(deps, st, d.label, false);
	else
		deps.hover.hide();
}

function arrange_listen(deps: t_arrange_deps, st: t_state, win: Window): void
{
	/* 1. the pointer on #main: press, move, let go, lost */
	deps.main.addEventListener("pointerdown", (e) => press(deps, st, e));
	deps.main.addEventListener("pointermove", (e) => move(deps, st, e));
	deps.main.addEventListener("pointerup", () => finish(deps, st, true));
	deps.main.addEventListener("pointercancel", () => finish(deps, st, false));
	deps.main.addEventListener("lostpointercapture",
		() => finish(deps, st, true));
	/* 2. leaving #main clears the hover marks */
	deps.main.addEventListener("pointerleave", () =>
	{
		if (!st.drag && st.marked)
			st.marked.classList.remove("grab", "edge-l", "edge-r", "edge-t",
				"edge-b");
	});
	/* Escape undoes a drag before any key action sees it */
	win.addEventListener("keydown", (e: KeyboardEvent) =>
	{
		if (e.key !== "Escape" || !st.drag?.live)
			return;
		e.stopImmediatePropagation();
		e.preventDefault();
		finish(deps, st, false);
	}, true);
}
