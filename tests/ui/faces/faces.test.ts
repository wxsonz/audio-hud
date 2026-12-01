// Tests of ui/faces, one per behaviour of its CONTRACT.md (PROOF-2).
// The tile's DOM is a small fake that logs every write.
import { test } from "node:test";
import assert from "node:assert/strict";
import { golden_check } from "../../golden/golden.ts";
import { rng } from "../../golden/signals.ts";
import { fake_view } from "../../support/ui_fakes.ts";
import type { t_view_view } from "../../../shared/ui_context.ts";
import type { t_tile_dom } from "../../../ui/page/index.ts";
import
{
	face_cell, face_cols_width, face_flag, face_pack_fill, face_pack_rows,
	face_plan, face_visible_length, faces_create,
} from "../../../ui/faces/index.ts";

type t_fake_tile =
{
	dom: t_tile_dom;
	log: string[];
	area: { clientWidth: number; clientHeight: number };
	sec: { dataset: Record<string, string | undefined> };
	face: { style: Record<string, string>; innerHTML: string };
};

function fake_tile(id: string, w: number, h: number): t_fake_tile
{
	/* 1. the state the tile's elements share */
	const log: string[] = [];
	const area = { clientWidth: w, clientHeight: h };
	const sec = { dataset: {} as Record<string, string | undefined> };
	const cv_style: Record<string, string> = {};
	const face_style: Record<string, string> = {};
	let html = "";

	/* 2. the canvas and the face element, logging their writes */
	const cv = {
		parentElement: area,
		style: cv_style,
		removeAttribute: (name: string) => log.push(`cv.remove ${name}`),
	};
	const face = {
		style: face_style,
		removeAttribute: (name: string) => log.push(`face.remove ${name}`),
		get innerHTML(): string
		{
			return html;
		},
		set innerHTML(v: string)
		{
			html = v;
			log.push("face.innerHTML");
		},
	};

	/* 3. the tile as the page gives it */
	const dom = { id, sec, cv, face } as unknown as t_tile_dom;

	return { dom, log, area, sec, face };
}

type t_rig =
{
	tile: t_fake_tile;
	layouts: number[];
	set: { nerd: 0 | 1 | 2; depth: number };
	face: ReturnType<typeof faces_create>;
};

function rig(id: string, w = 300, h = 160, extra = false): t_rig
{
	/* 1. the tile and the view the test can turn */
	const tile = fake_tile(id, w, h);
	const layouts: number[] = [];
	const set = { nerd: 0 as 0 | 1 | 2, depth: 0 };
	const view: t_view_view = {
		...fake_view(),
		nerd_level: () => set.nerd,
		depth: () => set.depth,
	};

	/* 2. the folder under test, wired to them */
	const face = faces_create({
		view,
		tiles: { [id]: tile.dom },
		extra_ids: extra ? [id] : [],
		request_layout: () => layouts.push(layouts.length),
	});

	return { tile, layouts, set, face };
}

const CELLS = [
	face_flag("<b>locked</b>"), face_cell("M", "-23.0", "LUFS", 2),
	face_cell("TP", "-1.0", "", 3), face_cell("x", "1", "", 0),
];

test("B1 packing functions return what the old code returned", () =>
{
	const next = rng(5);
	const cases: unknown[] = [];

	for (let i = 0; i < 40; i++)
	{
		const n = 1 + Math.floor(next() * 18);
		const lens = Array.from(
			{ length: n }, () => 3 + Math.floor(next() * 22));
		const prios = Array.from({ length: n }, () => Math.floor(next() * 4));
		const w = 80 + Math.floor(next() * 500);
		const h = 40 + Math.floor(next() * 200);
		const id = ["loud", "rhythm", "tone", "bal", "harm", "neck", "track",
			"chain", "func", "scale", "stereo"][i % 11];
		const mode = ["stack", "side", "num"][i % 3];

		cases.push({
			id, mode, prios, lens, w, h,
			cols_w: [1, 2, 3].map((c) => face_cols_width(lens, c)),
			fill: face_pack_fill(lens, w, h),
			rows: face_pack_rows(lens, w, 10),
			plan: face_plan({
				id, mode, prios, lens, w, h, key: `${mode}|${w}|${h}|${n}`,
			}),
		});
	}
	golden_check("ui_faces_packing", cases);
});

test("B2 cells and flags are built as the old C and Fl did", () =>
{
	golden_check("ui_faces_cells", {
		c: [
			face_cell("M", "-23.0", "LUFS", 0), face_cell("TP", "–"),
			face_cell("x", "1", "", 3),
		],
		fl: [face_flag("<b>locked</b>"), face_flag("<i>listening</i>", 2)],
		vlen: ["", "abc", "<i>k</i> 12", "a &amp; b", "<b>x</b>&lt;"].map(
			(s) => face_visible_length(s)),
	});
});

test("B3 arr_mode follows nerd-only tiles, depth and level", () =>
{
	const track = rig("track", 300, 160, true);
	const chain = rig("chain", 300, 160, true);
	const loud = rig("loud");
	const harm = rig("harm");

	/* nerd-only tiles: side for track, stack for chain, "" without nerd */
	assert.equal(track.face.arr_mode("track"), "");
	track.set.nerd = 1;
	chain.set.nerd = 2;
	assert.equal(track.face.arr_mode("track"), "side");
	assert.equal(chain.face.arr_mode("chain"), "stack");
	chain.set.depth = 2;
	assert.equal(chain.face.arr_mode("chain"), "stack");

	/* depth 2 is side, depth 1 or nerd level 1 is num */
	assert.equal(loud.face.arr_mode("loud"), "");
	loud.set.depth = 2;
	assert.equal(loud.face.arr_mode("loud"), "side");
	loud.set.depth = 1;
	assert.equal(loud.face.arr_mode("loud"), "num");
	loud.set.depth = 0;
	loud.set.nerd = 1;
	assert.equal(loud.face.arr_mode("loud"), "num");

	/* nerd level 2: side for round tiles, stack for the rest */
	loud.set.nerd = 2;
	harm.set.nerd = 2;
	assert.equal(loud.face.arr_mode("loud"), "stack");
	assert.equal(harm.face.arr_mode("harm"), "side");
	assert.equal(loud.face.carries_values("loud"), true);
	assert.equal(harm.face.carries_values("harm"), true);
	loud.set.nerd = 1;
	assert.equal(loud.face.carries_values("loud"), false);
});

test("B4 no mode: the arrangement is removed, layout asked", () =>
{
	const r = rig("loud");

	r.set.nerd = 2;
	r.face.layout("loud", CELLS);
	assert.equal(r.tile.sec.dataset.arr, "stack");
	const asked = r.layouts.length;

	r.set.nerd = 0;
	r.tile.log.length = 0;
	r.face.layout("loud", CELLS);
	assert.equal(r.tile.sec.dataset.arr, undefined);
	assert.deepEqual(r.tile.log, ["cv.remove style", "face.remove style"]);
	assert.equal(r.layouts.length, asked + 1);

	/* nothing left to remove: no further write, no request */
	r.tile.log.length = 0;
	r.face.layout("loud", CELLS);
	assert.deepEqual(r.tile.log, []);
	assert.equal(r.layouts.length, asked + 1);
});

test("B5 same shape: plan reused, only changed html written", () =>
{
	const r = rig("loud");

	r.set.nerd = 2;
	r.face.layout("loud", CELLS);
	const style = { ...r.tile.face.style };
	const asked = r.layouts.length;

	assert.ok(r.tile.face.innerHTML.includes("<span>"));
	assert.ok(!r.tile.face.innerHTML.includes("<i>x</i>"));

	/* same cells again: no write at all */
	r.tile.log.length = 0;
	r.face.layout("loud", CELLS);
	assert.deepEqual(r.tile.log, []);
	assert.equal(r.layouts.length, asked);

	/* a shorter value of the same shape: only the html is rewritten */
	r.face.layout("loud", [
		CELLS[0], face_cell("M", "-2", "LUFS", 2), CELLS[2], CELLS[3],
	]);
	assert.deepEqual(r.tile.log, ["face.innerHTML"]);
	assert.deepEqual(r.tile.face.style, style);
	assert.equal(r.layouts.length, asked);

	/* a value that outgrows its slot: a new plan and a layout request */
	r.tile.log.length = 0;
	r.face.layout("loud", [
		CELLS[0], face_cell("M", "-123456.789012345", "LUFS", 2), CELLS[2],
		CELLS[3],
	]);
	assert.equal(r.layouts.length, asked + 1);
});

test("B6 a tile with no room is not written", () =>
{
	const zero_w = rig("loud", 0, 160);
	const zero_h = rig("loud", 300, 0);

	for (const r of [zero_w, zero_h])
	{
		r.set.nerd = 2;
		r.face.layout("loud", CELLS);
		assert.deepEqual(r.tile.log, []);
		assert.equal(r.tile.sec.dataset.arr, undefined);
		assert.deepEqual(r.tile.face.style, {});
		assert.equal(r.tile.face.innerHTML, "");
		assert.equal(r.layouts.length, 0);
	}
});
