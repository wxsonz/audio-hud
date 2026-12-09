// Tests of ui/arrange, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { t_grid_cell, t_layout } from "../../../shared/index.ts";
import type { t_arrange_op, t_layout_ui } from "../../../ui/layout/index.ts";
import
{
	DRAG_PX, arrange_create, drop_label, drop_of, inner_sides, size_label,
	zone_of,
} from "../../../ui/arrange/index.ts";

const c = (x: number, y: number, w: number, h: number): t_grid_cell =>
	({ x, y, w, h });
const ALL = { l: true, r: true, t: true, b: true };

test("B1 zone_of: an inner edge band resizes, the rest moves", () =>
{
	/* 1. a 200 x 100 box at (100, 0) */
	const box = { l: 100, t: 0, w: 200, h: 100 };

	assert.deepEqual(zone_of(103, 50, box, ALL), { kind: "edge", side: "l" });
	assert.deepEqual(zone_of(296, 50, box, ALL), { kind: "edge", side: "r" });
	assert.deepEqual(zone_of(200, 97, box, ALL), { kind: "edge", side: "b" });
	assert.deepEqual(zone_of(200, 50, box, ALL), { kind: "move" });
	/* 2. the border of #main never resizes */
	assert.deepEqual(zone_of(103, 50, box, { ...ALL, l: false }),
		{ kind: "move" });
	/* 3. a small module: a quarter of it at most */
	const small = { l: 0, t: 0, w: 20, h: 20 };

	assert.deepEqual(zone_of(7, 10, small, ALL), { kind: "move" });
	assert.deepEqual(inner_sides(box, { l: 0, t: 0, w: 300, h: 100 }),
		{ l: true, r: false, t: false, b: false });
});

test("B2 drop_of: centre swaps, a side band inserts, own place is null", () =>
{
	/* 1. two halves of the board */
	const cells = { a: c(0, 0, 12, 24), b: c(12, 0, 12, 24) };

	assert.deepEqual(drop_of(18, 12, cells, "a"),
		{ mode: "swap", target: "b" });
	assert.deepEqual(drop_of(13, 12, cells, "a"),
		{ mode: "insert", target: "b", side: "l" });
	assert.deepEqual(drop_of(18, 1, cells, "a"),
		{ mode: "insert", target: "b", side: "t" });
	assert.equal(drop_of(6, 12, cells, "a"), null);
	assert.equal(drop_of(30, 12, cells, "a"), null);
	/* 2. the labels */
	assert.equal(drop_label({ mode: "swap", target: "b" }, "A", "B"), "A ⇄ B");
	assert.equal(drop_label({ mode: "insert", target: "b", side: "t" }, "A",
		"B"), "A → above B");
	assert.equal(size_label("A", c(0, 0, 6, 12)), "A · 6 × 12 of 24");
});

/* ---------- a fake page: #main, two modules, a layout that logs ---------- */

type t_fake =
{
	el: HTMLElement;
	classes: Set<string>;
	style: Record<string, string>;
	box: { l: number; t: number; w: number; h: number };
	animations: number;
};

function fake(box: t_fake["box"]): t_fake
{
	/* 1. the record the test reads */
	const f: t_fake = {
		classes: new Set(), style: {}, box, animations: 0,
		el: {} as HTMLElement,
	};

	/* 2. the element the folder sees */
	f.el = {
		classList: {
			add: (...n: string[]) => n.forEach((x) => f.classes.add(x)),
			remove: (...n: string[]) => n.forEach((x) => f.classes.delete(x)),
			toggle: (n: string, on: boolean) =>
				(on ? f.classes.add(n) : f.classes.delete(n)),
			contains: (n: string) => f.classes.has(n),
		},
		style: f.style,
		contains: (n: unknown) => n === f.el,
		/* a held one is where its inline left and top put it */
		getBoundingClientRect: () => ({
			left: f.style.left ? parseFloat(f.style.left) : f.box.l,
			top: f.style.top ? parseFloat(f.style.top) : f.box.t,
			width: f.box.w, height: f.box.h,
		}),
		animate: () =>
		{
			f.animations++;
		},
	} as unknown as HTMLElement;
	return f;
}

type t_world =
{
	log: string[];
	tips: string[];
	a: t_fake;
	b: t_fake;
	fire: (name: string, e: Record<string, unknown>) => void;
	key: (k: string) => void;
	timers: (() => void)[];
	cells: Record<string, t_grid_cell>;
};

function world(): t_world
{
	/* 1. #main 1200 x 240 at (0, 0): a on the left half, b on the right */
	const handlers = new Map<string, (e: unknown) => void>();
	const keys: ((e: unknown) => void)[] = [];
	const main = fake({ l: 0, t: 0, w: 1200, h: 240 });
	const a = fake({ l: 0, t: 0, w: 600, h: 240 });
	const b = fake({ l: 600, t: 0, w: 600, h: 240 });
	const log: string[] = [];
	const tips: string[] = [];
	const timers: (() => void)[] = [];
	const w: t_world = {
		log, tips, a, b, timers,
		cells: { a: c(0, 0, 12, 24), b: c(12, 0, 12, 24) },
		fire: (name, e) => handlers.get(name)?.({ pointerId: 1, ...e }),
		key: (k) => keys.forEach((fn) => fn({
			key: k, stopImmediatePropagation: () => log.push("stop"),
			preventDefault: () => undefined,
		})),
	};

	Object.assign(main.el, {
		addEventListener: (n: string, fn: (e: unknown) => void) =>
			handlers.set(n, fn),
		setPointerCapture: () => log.push("capture"),
	});

	/* 2. the layout: every request logged, cells as the test sets them */
	const defs = [
		{ id: "a", title: "A", desc: "", el: a.el },
		{ id: "b", title: "B", desc: "", el: b.el },
	];
	const layout = {
		defs: () => defs,
		def: (id: string) => defs.find((d) => d.id === id),
		freeze: () => log.push("freeze") > 0,
		snapshot: () => ({ name: `snap${log.length}`, slots: [] }),
		restore: (l: t_layout) => log.push(`restore ${l.name}`),
		arrange: (op: t_arrange_op) =>
		{
			log.push(`arrange ${JSON.stringify(op)}`);
			return true;
		},
		cells: () => w.cells,
		hold: (id: string) => log.push(`hold ${id}`),
		overlay: (on: boolean, g?: t_grid_cell | null) =>
			log.push(`overlay ${on} ${g ? JSON.stringify(g) : "-"}`),
	} as unknown as t_layout_ui;
	const arr = arrange_create({
		main: main.el, layout,
		hover: {
			show: (t) => tips.push(t), hide: () => tips.push("(hide)"),
			pause: (on) => log.push(`pause ${on}`),
		},
		viewport: () => ({ w: 1200, h: 300 }),
		later: (_ms, fn) => timers.push(fn),
	});

	arr.install({
		addEventListener: (_n: string, fn: (e: unknown) => void) =>
			keys.push(fn),
	} as unknown as Window);
	return w;
}

const at = (target: t_fake, x: number, y: number): Record<string, unknown> =>
	({ target: target.el, clientX: x, clientY: y, button: 0 });

test("B3 hovering marks the zone: grab in the centre, the edge near one", () =>
{
	const w = world();

	w.fire("pointermove", at(w.a, 300, 120));
	assert.ok(w.a.classes.has("grab"));
	w.fire("pointermove", at(w.a, 596, 120));
	assert.ok(w.a.classes.has("edge-r"));
	assert.ok(!w.a.classes.has("grab"));
	w.fire("pointermove", at(w.a, 3, 120));
	assert.ok(w.a.classes.has("grab"), "the border of #main is no edge");
	w.fire("pointermove", at(w.b, 900, 120));
	assert.equal(w.a.classes.size, 0, "the last one is cleared");
	w.fire("pointerleave", {});
	assert.equal(w.b.classes.size, 0);
});

test("B4 a press that moves less than DRAG_PX is a click", () =>
{
	const w = world();

	w.fire("pointerdown", at(w.a, 300, 120));
	w.fire("pointermove", at(w.a, 300 + DRAG_PX - 1, 120));
	w.fire("pointerup", {});
	assert.deepEqual(w.log, ["capture"]);
	/* a right press is never ours */
	w.fire("pointerdown", { ...at(w.a, 300, 120), button: 2 });
	assert.deepEqual(w.log, ["capture"]);
});

test("B5 carrying: frozen, held, each landing one arrange, kept on let go",
	() =>
{
	/* 1. press the centre of a, move past DRAG_PX */
	const w = world();

	w.fire("pointerdown", at(w.a, 300, 120));
	w.fire("pointermove", at(w.a, 320, 120));
	assert.deepEqual(w.log.slice(0, 4),
		["capture", "freeze", "pause true", `overlay true ${
			JSON.stringify(c(0, 0, 12, 24))}`]);
	assert.ok(w.a.classes.has("held"));
	assert.equal(w.a.style.left, "20px");
	assert.ok(w.log.includes("hold a"));

	/* 2. over b's centre: restore the board, one swap, its label */
	w.log.length = 0;
	w.fire("pointermove", at(w.a, 900, 120));
	assert.deepEqual(w.log.slice(0, 2), ["restore snap2",
		'arrange {"kind":"swap","a":"a","b":"b"}']);
	assert.equal(w.tips.at(-1), "A ⇄ B");
	/* the same landing again changes nothing */
	w.log.length = 0;
	w.fire("pointermove", at(w.a, 910, 120));
	assert.equal(w.log.length, 0);
	/* b's left band: an insert */
	w.fire("pointermove", at(w.a, 620, 120));
	assert.ok(w.log.includes(
		'arrange {"kind":"insert","id":"a","target":"b","side":"l"}'));

	/* 3. let go: kept, put down with a glide, the label stays a while */
	w.log.length = 0;
	w.fire("pointerup", {});
	assert.ok(!w.a.classes.has("held"));
	assert.equal(w.a.style.left, "");
	assert.ok(w.log.includes("hold "));
	assert.ok(!w.log.some((l) => l.startsWith("restore")));
	assert.ok(w.log.includes("pause false"));
	assert.equal(w.a.animations, 1);
	assert.equal(w.tips.at(-1), "A → left of B");
	w.timers.forEach((fn) => fn());
	assert.equal(w.tips.at(-1), "(hide)");
});

test("B6 resizing: each new unit restores the board and resizes to it", () =>
{
	const w = world();

	w.cells = { a: c(0, 0, 9, 24), b: c(9, 0, 15, 24) };
	w.fire("pointerdown", at(w.a, 597, 120));
	w.fire("pointermove", at(w.a, 450, 120));
	assert.ok(!w.a.classes.has("held"), "a resize does not lift it");
	assert.ok(w.log.includes(
		'arrange {"kind":"resize","id":"a","side":"r","to":6}'),
		"the edge at 9 moves the 3 units the pointer did");
	assert.equal(w.tips.at(-1), "A · 9 × 24 of 24");
	w.log.length = 0;
	w.fire("pointermove", at(w.a, 455, 120));
	assert.equal(w.log.length, 0, "still 3 units");
	w.fire("pointerup", {});
	assert.ok(!w.log.some((l) => l.startsWith("restore")));
});

test("B7 Escape, a cancel, or a drop on its own place restores the start",
	() =>
{
	/* 1. Escape during a carry */
	const w = world();

	w.fire("pointerdown", at(w.a, 300, 120));
	w.fire("pointermove", at(w.a, 900, 120));
	w.key("Escape");
	assert.ok(w.log.includes("stop"));
	assert.equal(w.log.filter((l) => l === "restore snap1").length, 1,
		"the layout from before the freeze");
	assert.ok(!w.a.classes.has("held"));

	/* 2. a cancelled pointer */
	const v = world();

	v.fire("pointerdown", at(v.a, 300, 120));
	v.fire("pointermove", at(v.a, 900, 120));
	v.fire("pointercancel", {});
	assert.ok(v.log.includes("restore snap1"));

	/* 3. back over its own place, let go */
	const u = world();

	u.fire("pointerdown", at(u.a, 300, 120));
	u.fire("pointermove", at(u.a, 900, 120));
	u.fire("pointermove", at(u.a, 200, 120));
	u.fire("pointerup", {});
	assert.ok(u.log.includes("restore snap1"));
	/* Escape with nothing going on is left to the keys */
	u.log.length = 0;
	u.key("Escape");
	assert.equal(u.log.length, 0);
});
