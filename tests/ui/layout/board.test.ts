// Tests of the hand-arranged board of ui/layout (B10, B11; decision 012).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { t_grid_cell, t_slot } from "../../../shared/index.ts";
import { fake_player, fake_view } from "../../support/ui_fakes.ts";
import type { t_cells } from "../../../ui/layout/layout_grid.ts";
import
{
	GRID, grid_add, grid_fill, grid_from_lines, grid_grow, grid_insert,
	grid_place_hidden, grid_push, grid_remove, grid_resize, grid_shown,
	grid_split, grid_swap, grid_valid,
} from "../../../ui/layout/layout_grid.ts";
import { layout_create, layout_sanitize } from "../../../ui/layout/index.ts";
import type { t_layout_ui } from "../../../ui/layout/index.ts";
import { fake_page } from "./fake_dom.ts";
import type { t_fake_page } from "./fake_dom.ts";

const c = (x: number, y: number, w: number, h: number): t_grid_cell =>
	({ x, y, w, h });

/*
 * The sketch of the request, as a board: a spectrogram on the left half,
 * full height; loud over rhythm on the right, rhythm split with tone.
 *   [spec        ][loud          ]
 *   [spec        ][rhythm ][tone ]
 */
function board(): t_cells
{
	return {
		spec: c(0, 0, 12, 24), loud: c(12, 0, 12, 12),
		rhythm: c(12, 12, 6, 12), tone: c(18, 12, 6, 12),
	};
}

test("B10 grid: valid boards tile exactly; swap, insert, remove keep tiling",
	() =>
{
	/* 1. tiling */
	assert.ok(grid_valid(board()));
	assert.ok(!grid_valid({ ...board(), tone: c(18, 12, 5, 12) }), "gap");
	assert.ok(!grid_valid({ ...board(), tone: c(17, 12, 7, 12) }), "overlap");
	assert.ok(!grid_valid({ ...board(), tone: c(18, 12, 6.5, 12) }));

	/* 2. swap trades cells */
	const sw = grid_swap(board(), "spec", "tone") as t_cells;

	assert.deepEqual(sw.spec, c(18, 12, 6, 12));
	assert.deepEqual(sw.tone, c(0, 0, 12, 24));
	assert.equal(grid_swap(board(), "spec", "spec"), null);

	/* 3. remove: the one exact neighbour takes the hole (tone -> rhythm) */
	const rm = grid_remove(board(), "tone") as t_cells;

	assert.deepEqual(rm.rhythm, c(12, 12, 12, 12));
	assert.ok(grid_valid(rm));
	/* loud's hole: spec sticks out on the left; rhythm + tone span it from
		below */
	const rm2 = grid_remove(board(), "loud") as t_cells;

	assert.deepEqual(rm2.rhythm, c(12, 0, 6, 24));
	assert.deepEqual(rm2.tone, c(18, 0, 6, 24));

	/* 4. insert: tone leaves (rhythm takes it), then takes spec's top half */
	const ins = grid_insert(board(), "tone", "spec", "t") as t_cells;

	assert.deepEqual(ins.tone, c(0, 0, 12, 12));
	assert.deepEqual(ins.spec, c(0, 12, 12, 12));
	assert.deepEqual(ins.rhythm, c(12, 12, 12, 12));
	assert.ok(grid_valid(ins));
	assert.equal(grid_insert(board(), "tone", "tone", "l"), null);
});

test("B10 grid: a resize moves the whole straight edge, each module >= 2",
	() =>
{
	/* 1. spec's right edge is one line from top to bottom: all of it moves */
	const r = grid_resize(board(), "spec", "r", 8) as t_cells;

	assert.deepEqual(r.spec, c(0, 0, 8, 24));
	assert.deepEqual(r.loud, c(8, 0, 16, 12));
	assert.deepEqual(r.rhythm, c(8, 12, 10, 12));
	assert.ok(grid_valid(r));

	/* 2. clamped so rhythm keeps GRID_MIN; the border never moves */
	const far = grid_resize(board(), "spec", "r", 30) as t_cells;

	assert.deepEqual(far.rhythm, c(16, 12, 2, 12));
	assert.equal(grid_resize(board(), "spec", "l", 4), null);
	assert.equal(grid_resize(board(), "spec", "r", 12), null);

	/* 3. the edge between rhythm and tone moves alone */
	const rt = grid_resize(board(), "tone", "l", 20) as t_cells;

	assert.deepEqual(rt.rhythm, c(12, 12, 8, 12));
	assert.deepEqual(rt.loud, c(12, 0, 12, 12));

	/* 4. push: a module at its least moves on and the next one gives */
	const row: t_cells = {
		a: c(0, 0, 4, 24), b: c(4, 0, 2, 24), d: c(6, 0, 18, 24),
	};
	const pushed = grid_push(row, "a", "r", 10) as t_cells;

	assert.equal(grid_resize(row, "a", "r", 10), null, "b is at its least");
	assert.deepEqual(pushed.a, c(0, 0, 10, 24));
	assert.deepEqual(pushed.b, c(10, 0, 2, 24));
	assert.deepEqual(pushed.d, c(12, 0, 12, 24));
	const back = grid_push(row, "d", "l", 1) as t_cells;

	assert.deepEqual(back.a, c(0, 0, 2, 24));
	assert.deepEqual(back.b, c(2, 0, 2, 24));
	assert.deepEqual(back.d, c(4, 0, 20, 24));

	/* 5. grow: the far edge, or the near one at the border */
	assert.deepEqual((grid_grow(board(), "spec", "r", 2) as t_cells).spec,
		c(0, 0, 14, 24));
	assert.deepEqual((grid_grow(board(), "tone", "r", 2) as t_cells).tone,
		c(16, 12, 8, 12));
});

test("B10 grid: freeze from px boxes, hidden halves, holes filled to draw",
	() =>
{
	/* 1. shares to whole units: at least GRID_MIN, the rest by share,
		overflowing px lines too */
	assert.deepEqual(grid_split([311, 689], 24, 2), [7, 17]);
	assert.deepEqual(grid_split([120, 120, 120, 2000], 24, 2), [2, 2, 2, 18]);
	assert.deepEqual(grid_split([0, 0, 0], 24, 2), [8, 8, 8]);
	assert.equal(grid_split(new Array(25).fill(1), 24, 2), null);
	const cells = grid_from_lines([
		{ ids: ["a", "b"], lens: [311, 689], cross: 300 },
	]) as t_cells;

	assert.deepEqual(cells.a, c(0, 0, 7, 24));
	assert.deepEqual(cells.b, c(7, 0, 17, 24));
	const two = grid_from_lines([
		{ ids: ["a"], lens: [900], cross: 150 },
		{ ids: ["b", "d"], lens: [500, 500], cross: 150 },
		{ ids: [], lens: [], cross: 0 },
	]) as t_cells;

	assert.deepEqual(two.b, c(0, 12, 12, 12));

	/* 2. hidden ids take the far half of the one before; hiding gives it
		back exactly */
	const ids = ["a", "x", "b"];
	const all = grid_place_hidden(cells, ids, 1000 / 300) as t_cells;

	assert.ok(grid_valid(all));
	assert.equal(all.a.w * all.a.h + all.x.w * all.x.h, 7 * 24);
	const shown = grid_shown(all, ["a", "x", "b"], new Set(["a", "b"]));

	assert.deepEqual(shown, cells);

	/* 3. add splits along the longer side on screen */
	const add = grid_add(board(), "neck", "loud", 1700 / 300) as t_cells;

	assert.deepEqual(add.loud, c(12, 0, 6, 12));
	assert.deepEqual(add.neck, c(18, 0, 6, 12));

	/* 4. a pinwheel's centre: every side's neighbour sticks out, so the
		hole stays (fill answers null) */
	const wheel: t_cells = {
		a: c(0, 0, 16, 8), b: c(16, 0, 8, 16), d: c(8, 16, 16, 8),
		e: c(0, 8, 8, 16),
	};

	assert.equal(grid_fill(wheel, c(8, 8, 8, 8)), null);
	assert.equal(GRID, 24);
});

type t_rig = { ui: t_layout_ui; page: t_fake_page; changes: number[] };

function rig(vertical = false, view = fake_view()): t_rig
{
	/* 1. a layout owner on a 1200 x 300 fake page */
	const page = fake_page();
	const changes: number[] = [];
	const ui = layout_create({
		dom: page.dom, view, player: fake_player(),
		fetch_json: async () => ({}), put_json: async () => undefined,
		get_sources: () => ({ mode: "all", apps: [] }),
		queue_layout: () => undefined,
		/* as the page does: an edit re-applies */
		on_change: () =>
		{
			changes.push(1);
			ui.apply();
		},
		set_timer: () => 0, clear_timer: () => undefined,
	});

	/* 2. the size of #main, and the direction asked */
	page.main.clientWidth = 1200;
	page.main.clientHeight = 300;
	if (vertical)
	{
		ui.cycle_stack();
		ui.cycle_stack();
	}
	return { ui, page, changes };
}

/* the mix layout dealt into one row: each shown module a px box */
function lay_out_row(r: t_rig): void
{
	const shown = r.ui.shown_ids();
	const w = 1200 / shown.length;

	r.ui.apply();
	r.page.main.rect = { left: 0, top: 0, width: 1200, height: 300 };
	r.page.lines[0].rect = { left: 0, top: 0, width: 1200, height: 300 };
	shown.forEach((id, i) =>
	{
		r.page.el(id).rect = { left: i * w, top: 0, width: w, height: 300 };
	});
}

test("B10 board: freeze, draw on the grid, arrange, sanitize, g deals again",
	() =>
{
	/* 1. freeze the dealt row: every slot gets a cell, the board is drawn */
	const r = rig();

	lay_out_row(r);
	assert.equal(r.ui.grid_on(), false);
	assert.equal(r.ui.freeze(), true);
	assert.equal(r.ui.grid_on(), true);
	assert.ok(r.page.main.classes.has("grid"));
	const cells = r.ui.cells();

	assert.deepEqual(Object.keys(cells).sort(), [...r.ui.shown_ids()].sort());
	assert.equal(cells.spec.x, 0);
	assert.equal(r.page.el("spec").style.gridArea, "1 / 1 / span 24 / span 3");
	assert.ok(r.page.el("track").classes.has("off"), "nerd-only stays off");

	/* 2. a swap and a resize, in the frame on screen */
	assert.ok(r.ui.arrange({ kind: "swap", a: "spec", b: "loud" }));
	assert.equal(r.ui.cells().loud.x, 0);
	assert.equal(r.ui.slots()[0].id, "loud", "slots in reading order");
	/* each of 8 is 3 units: the ones after give one each (GRID_MIN 2) */
	assert.ok(r.ui.arrange({ kind: "resize", id: "loud", side: "r", to: 9 }));
	assert.equal(r.ui.cells().loud.w, 9);
	assert.ok(Object.values(r.ui.cells()).every((x) => x.w >= 2));

	/* 3. the saved board survives sanitising; a broken one is dropped */
	const saved = r.ui.snapshot();

	assert.deepEqual(layout_sanitize(saved, 0).slots, saved.slots);
	const broken = structuredClone(saved);

	(broken.slots[0].cell as t_grid_cell).w = 1;
	assert.ok(layout_sanitize(broken, 0).slots.every((s: t_slot) => !s.cell));

	/* 4. g deals again, keeping the lines */
	r.ui.cycle_lines();
	assert.equal(r.ui.grid_on(), false);
	assert.equal(r.ui.lines(), 1);
	r.ui.apply();
	assert.ok(!r.page.main.classes.has("grid"));
	assert.equal(r.page.el("loud").style.gridArea, "");
});

test("B10 board: vertical shows it transposed; keys act on cells", () =>
{
	/* 1. freeze side by side, then stack top to bottom */
	const r = rig();

	lay_out_row(r);
	r.ui.freeze();
	const side = r.ui.cells().spec;

	r.ui.cycle_stack();
	r.ui.cycle_stack();
	r.ui.apply();
	const down = r.ui.cells().spec;

	assert.deepEqual(down, { x: side.y, y: side.x, w: side.h, h: side.w });

	/* 2. a resize on the bottom edge on screen is the right edge stored */
	assert.ok(r.ui.arrange({ kind: "resize", id: "spec", side: "b", to: 4 }));
	assert.equal(r.ui.cells().spec.h, 4);
	assert.equal(r.ui.slots().find((s) => s.id === "spec")?.cell?.w, 4);

	/* 3. H/L, < >, x and add on the board */
	const before = r.ui.cells();
	const vis = r.ui.shown_ids();

	assert.equal(r.ui.move_focused(0, 1), 1);
	assert.deepEqual(r.ui.cells()[vis[0]], before[vis[1]]);
	const i = r.ui.slots().findIndex((s) => s.id === "spec");
	const w0 = r.ui.slots()[i].cell?.w ?? 0;

	/* two units, as far as the neighbour keeps GRID_MIN */
	r.ui.scale_width(i, 1.2);
	const w1 = r.ui.slots().find((s) => s.id === "spec")?.cell?.w ?? 0;

	assert.ok(w1 > w0 && w1 <= w0 + 2, `${w0} -> ${w1}`);
	r.ui.remove_at(r.ui.slots().findIndex((s) => s.id === "tone"));
	assert.equal(r.ui.grid_on(), true);
	assert.ok(!r.ui.slots().some((s) => s.id === "tone"));
	r.ui.choose("add", 0, "neck");
	assert.equal(r.ui.grid_on(), true);
	assert.ok(r.ui.cells().neck);

	/* 4. restore brings a snapshot back */
	r.ui.restore(r.ui.snapshot());
	assert.equal(r.ui.grid_on(), true);
});

/* a fake layout engine: the box of a module from its grid-area on a
	1200 x 300 board (50 x 12.5 px per unit) */
function grid_boxes(r: t_rig): void
{
	for (const id of r.ui.shown_ids())
	{
		const el = r.page.el(id);

		el.getBoundingClientRect = () =>
		{
			/* 1. row / col / span h / span w, then px */
			const [row, col, h, w] = el.style.gridArea
				.split("/").map((p) => Number(p.replace("span", "")));
			const left = (col - 1) * 50;
			const top = (row - 1) * 12.5;

			return {
				left, top, width: w * 50, height: h * 12.5,
				right: left + w * 50, bottom: top + h * 12.5,
			};
		};
	}
}

test("B11 every apply glides what moved from its old box, not the held one",
	() =>
{
	/* 1. a frozen row whose boxes follow the grid */
	const r = rig();

	lay_out_row(r);
	r.ui.freeze();
	grid_boxes(r);
	const spec = r.page.el("spec");
	const loud = r.page.el("loud");
	const radar = r.page.el("radar");

	for (const id of r.ui.shown_ids())
		r.page.el(id).animations.length = 0;

	/* 2. spec and loud trade places; loud is held */
	r.ui.hold("loud");
	r.ui.arrange({ kind: "swap", a: "spec", b: "loud" });
	assert.equal(spec.animations.length, 1);
	const frames = spec.animations[0] as { transform: string }[];

	assert.match(frames[0].transform,
		/^translate\(-\d+px, 0px\) scale\(1, 1\)/);
	assert.equal(frames[1].transform, "none");
	assert.equal(loud.animations.length, 0, "the held one follows the pointer");
	assert.equal(radar.animations.length, 0, "did not move");

	/* 3. released: the next change glides it too */
	r.ui.hold("");
	r.ui.arrange({ kind: "swap", a: "spec", b: "loud" });
	assert.equal(loud.animations.length, 1);
});

test("B13 board: with the radar's map on, the radar fills its whole cell; "
	+ "off, the square inside it", () =>
{
	/* 1. a frozen row of 8 on 1200 x 300: the radar's cell is 3 x 24 units,
		150 x 300 px */
	const map = { on: true };
	const r = rig(false, { ...fake_view(), radar_map: () => map.on });
	const st = r.page.el("radar").style;

	lay_out_row(r);
	r.ui.freeze();
	assert.deepEqual(r.ui.cells().radar, c(3, 0, 3, 24));
	/* 2. on: the cell, 1 px border off; off: the square of its width */
	r.ui.fit();
	assert.deepEqual([st.width, st.height], ["149px", "299px"]);
	map.on = false;
	r.ui.fit();
	assert.deepEqual([st.width, st.height], ["149px", "149px"]);
});
