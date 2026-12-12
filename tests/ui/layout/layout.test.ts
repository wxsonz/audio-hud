// Tests of ui/layout, one per behaviour of its CONTRACT.md (PROOF-2).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import type { t_slot } from "../../../shared/index.ts";
import { fake_player, fake_view } from "../../support/ui_fakes.ts";
import type { t_layout_deps, t_layout_ui } from "../../../ui/layout/index.ts";
import
{
	layout_create, layout_defaults, layout_is_vertical, layout_line_sizes,
	layout_lines_needed, layout_sanitize, layout_square_px,
	layout_square_room,
} from "../../../ui/layout/index.ts";
import type { t_fake_page } from "./fake_dom.ts";
import { fake_page } from "./fake_dom.ts";
import { golden_read } from "../../golden/golden.ts";

type t_rig =
{
	ui: t_layout_ui;
	page: t_fake_page;
	changes: number[];
	puts: { url: string; body: unknown }[];
	queued: number[];
};

/* a layout owner on a fake page; override deps or the reply of GET /layout */
function make_rig(
	over: Partial<t_layout_deps> = {}, reply: unknown = {}): t_rig
{
	/* 1. the page and the logs of what the owner did */
	const page = fake_page();
	const changes: number[] = [];
	const puts: { url: string; body: unknown }[] = [];
	const queued: number[] = [];

	/* 2. the owner, on fakes */
	const ui = layout_create({
		dom: page.dom,
		view: fake_view(),
		player: fake_player(),
		fetch_json: async () => reply,
		put_json: async (url, body) =>
		{
			puts.push({ url, body });
		},
		get_sources: () => ({ mode: "all", apps: [] }),
		queue_layout: () => queued.push(1),
		on_change: () => changes.push(1),
		/* the real timer, which the B6 test mocks */
		set_timer: (fn, ms) => setTimeout(fn, ms) as unknown as number,
		clear_timer: (id) => clearTimeout(id),
		...over,
	});

	return { ui, page, changes, puts, queued };
}

function ids_of(slots: t_slot[]): string[]
{
	return slots.map((s) => s.id);
}

test("B1 layout_defaults has the 4 layouts mix, theory, groove, everything,"
	+ " and layout_sanitize answers as the old sanitize did", () =>
{
	const names = layout_defaults().map((l) => l.name);
	const pinned = golden_read("ui_layout_sanitize") as {
		sanitized: unknown[][];
	};
	const junk: unknown[] = [
		null, undefined, 5, "x", {}, { slots: "no" }, { name: 7, slots: [] },
		{ name: "mine", slots: [{ id: "spec", w: 2 }, { id: "spec", w: 1 }] },
		{ slots: [{ id: "zzz" }, { id: "loud", w: 99, nerd: true },
			{ id: "tone", w: "x" }, { id: "bal", w: 0.01 }, null, { w: 3 }] },
		{ slots: [
			{ id: "chain", w: -2, nerd: 0 }, { id: "harm", w: 1.25, nerd: 1 },
		] },
	];
	const got = [0, 1, 2, 3, 7].map((i) => junk.map((x) =>
		layout_sanitize(x, i)));

	assert.deepEqual(names, ["mix", "theory", "groove", "everything"]);
	assert.deepEqual(got, pinned.sanitized);
});

test("B2 When a layout lists an id twice or an unknown id, then only the"
	+ " first known one stays; widths are limited to 0.3..4; nerd and the"
	+ " layout's vertical only when a boolean, lines only when a whole"
	+ " 2..4", () =>
{
	const out = layout_sanitize({
		name: "t", slots: [
			{ id: "spec", w: 2 }, { id: "spec", w: 3 }, { id: "nope" },
			{ id: "loud", w: 99, nerd: true }, { id: "tone", w: 0.01, nerd: 0 },
		],
	}, 0);

	assert.deepEqual(out.slots, [
		{ id: "spec", w: 2 }, { id: "loud", w: 4, nerd: true },
		{ id: "tone", w: 0.3 },
	]);
	assert.ok(!("nerd" in out.slots[2]));
	assert.ok(!("vertical" in out));

	/* the direction: kept when a boolean, absent (auto) otherwise */
	const up = layout_sanitize(
		{ name: "u", slots: [], vertical: true, lines: 3 }, 0);
	const side = layout_sanitize({ name: "s", vertical: false }, 0);
	const flat = layout_sanitize({ name: "f", vertical: 1, lines: 1 }, 0);

	assert.equal(up.vertical, true);
	assert.equal(side.vertical, false);
	assert.equal(up.lines, 3);
	assert.deepEqual(up.slots, layout_defaults()[0].slots);
	assert.ok(!("vertical" in flat));
	assert.ok(!("lines" in flat));
	/* lines: a whole 2..4 only */
	for (const junk of [0, 5, 2.5, "x", -2, null])
	{
		const out = layout_sanitize({ lines: junk }, 0);

		assert.ok(!("lines" in out), String(junk));
	}
	assert.equal(layout_sanitize({ lines: "4" }, 0).lines, 4);
});

test("B3 shown_ids is the slots that are known, not nerd-only outside nerd"
	+ " mode, and not chain while Easy Effects has no active stack", () =>
{
	let level: 0 | 1 | 2 = 0;
	let ee = false;
	const rig = make_rig({
		view: { ...fake_view(), nerd_level: () => level },
		player: { ...fake_player(), ee_active: () => ee },
	});

	/* mix: track and chain are nerd-only */
	assert.deepEqual(rig.ui.shown_ids(),
		["spec", "radar", "loud", "rhythm", "tone", "bal", "stereo", "harm"]);
	level = 1;
	assert.deepEqual(rig.ui.shown_ids().slice(-2), ["harm", "track"]);
	ee = true;
	assert.deepEqual(rig.ui.shown_ids().slice(-2), ["track", "chain"]);

	/* everything: chain is a plain slot but still needs the stack */
	level = 0;
	rig.ui.switch_to(3);
	assert.ok(rig.ui.shown_ids().includes("chain"));
	ee = false;
	assert.ok(!rig.ui.shown_ids().includes("chain"));
});

test("B4 apply moves each shown module into #main in slot order, parks the"
	+ " rest in #parking, toggles .off, and sets flex-grow from the mode table"
	+ " times the slot width times 3 at depth 2; the radar is always square;"
	+ " #main is vertical exactly when vertical()",
() =>
{
	let level: 0 | 1 | 2 = 0;
	const rig = make_rig({
		view: {
			...fake_view(), nerd_level: () => level,
			depth: (id) => (id === "loud" ? 2 : 0),
		},
	});
	const mix = rig.ui.slots();

	mix[3].w = 2;
	rig.ui.apply();

	/* 1. order (one line: all in #line0, the others off) and parking */
	assert.deepEqual(rig.page.lines[0].children.map((c) => c.id),
		ids_of(mix));
	assert.deepEqual(rig.page.lines.map((l) => l.classes.has("off")),
		[false, true, true, true]);
	assert.deepEqual(rig.page.parking.children.map((c) => c.id).sort(),
		["func", "neck", "scale"]);
	assert.equal(rig.queued.length, 1);

	/* 2. off for nerd-only slots, grow from the glance table */
	assert.ok(rig.page.el("track").classes.has("off"));
	assert.ok(!rig.page.el("spec").classes.has("off"));
	assert.equal(rig.page.el("spec").style.flexGrow, "2.5");
	assert.equal(rig.page.el("loud").style.flexGrow, "4.2");
	assert.equal(rig.page.el("rhythm").style.flexGrow, "2");
	assert.equal(rig.page.el("tone").style.flexGrow, "1");
	assert.equal(rig.page.el("radar").style.flexGrow, "");

	/* 3. nerd and full tables */
	level = 1;
	rig.ui.apply();
	assert.equal(rig.page.el("spec").style.flexGrow, "1.3");
	level = 2;
	rig.ui.apply();
	assert.equal(rig.page.el("spec").style.flexGrow, "1.3");
	assert.equal(rig.page.el("harm").style.flexGrow, "1.35");
	assert.ok(!rig.page.el("track").classes.has("off"));

	/* 4. #main is vertical exactly when the layout is: auto (wide), side,
		vertical, auto */
	assert.ok(!rig.page.main.classes.has("vertical"));
	rig.ui.cycle_stack();
	rig.ui.cycle_stack();
	rig.ui.apply();
	assert.ok(rig.page.main.classes.has("vertical"));
	assert.equal(rig.page.el("harm").style.flexGrow, "1.35");
	rig.ui.cycle_stack();
	rig.ui.apply();
	assert.ok(!rig.page.main.classes.has("vertical"));
});

test("B5 When a visualizer is picked that is already shown elsewhere, then"
	+ " the two slots trade ids; add removes an existing copy and inserts"
	+ " after the focus", () =>
{
	const rig = make_rig();
	const before = ids_of(rig.ui.slots());

	/* 1. swap: slot 2 (loud) takes tone, slot 4 (tone) takes loud */
	rig.ui.choose("swap", 2, "tone");
	const swapped = ids_of(rig.ui.slots());

	assert.equal(swapped[2], "tone");
	assert.equal(swapped[4], "loud");
	assert.equal(swapped.length, before.length);

	/* 2. swap with an id that is not shown: it just replaces */
	rig.ui.choose("swap", 0, "func");
	assert.equal(rig.ui.slots()[0].id, "func");

	/* 3. add: the old copy goes, the new one lands after slot 1 */
	rig.ui.choose("add", 1, "bal");
	const added = ids_of(rig.ui.slots());

	assert.equal(added.filter((id) => id === "bal").length, 1);
	assert.equal(added[2], "bal");
	assert.deepEqual(rig.ui.slots()[2], { id: "bal", w: 1 });
	assert.equal(added.length, before.length);
});

test("B6 When an edit is made, then on_change runs (the page re-applies and"
	+ " saves); save PUTs {cur, layouts, sources} after 300 ms of quiet",
() =>
{
	mock.timers.enable({ apis: ["setTimeout"] });
	try
	{
		const sources = { mode: "only" as const, apps: ["spotify"] };
		const rig = make_rig({ get_sources: () => sources });

		/* 1. each kind of edit runs on_change once */
		rig.ui.move_slot("spec", "radar", true);
		rig.ui.scale_width(0, 1.2);
		rig.ui.toggle_nerd_only(0);
		rig.ui.remove_at(1);
		rig.ui.choose("add", 0, "func");
		rig.ui.reset_current();
		rig.ui.cycle_stack();
		rig.ui.cycle_lines();
		assert.equal(rig.changes.length, 8);
		assert.equal(rig.ui.move_focused(0, 1), 1);
		assert.equal(rig.changes.length, 9);

		/* 2. an edit that changes nothing does not */
		assert.equal(rig.ui.move_focused(0, -1), 0);
		rig.ui.remove_at(-1);
		rig.ui.scale_width(99, 1.2);
		rig.ui.toggle_nerd_only(99);
		rig.ui.move_slot("spec", "spec", true);
		assert.equal(rig.changes.length, 9);

		/* 3. one PUT, 300 ms after the last edit */
		mock.timers.tick(299);
		assert.equal(rig.puts.length, 0);
		rig.ui.switch_to(2);
		mock.timers.tick(299);
		assert.equal(rig.puts.length, 0);
		mock.timers.tick(1);
		assert.equal(rig.puts.length, 1);
		assert.equal(rig.puts[0].url, "/layout");
		const body = rig.puts[0].body as { cur: number; layouts: unknown };

		assert.equal(body.cur, 2);
		assert.equal((body.layouts as unknown[]).length, 4);
		assert.deepEqual(rig.puts[0].body, {
			cur: 2, layouts: body.layouts, sources,
		});
	}
	finally
	{
		mock.timers.reset();
	}
});

test("B7 When load finds layouts, then each of the 4 is sanitised and"
	+ " missing ones fall back to the default; cur is limited to 0..3; the"
	+ " answer is returned so the caller can restore sources", async () =>
{
	const sources = { mode: "except", apps: ["Firefox", "Mpv"] };
	const rig = make_rig({}, {
		cur: 9,
		layouts: [
			{ name: "a", slots: [{ id: "zzz" }, { id: "tone", w: 50 }] },
			null, { slots: "no" },
		],
		sources,
	});
	const file = await rig.ui.load();

	assert.equal(rig.ui.cur(), 3);
	assert.deepEqual(rig.ui.names(), ["a", "theory", "groove", "everything"]);
	rig.ui.switch_to(0);
	assert.deepEqual(rig.ui.slots(), [{ id: "tone", w: 4 }]);
	rig.ui.switch_to(1);
	assert.deepEqual(rig.ui.slots(), layout_defaults()[1].slots);
	rig.ui.switch_to(2);
	assert.deepEqual(rig.ui.slots(), layout_defaults()[2].slots);
	assert.deepEqual(file?.sources,
		{ mode: "except", apps: ["firefox", "mpv"] });

	/* an empty file keeps the defaults; a failing fetch answers null */
	const empty = await make_rig().ui.load();

	assert.deepEqual(empty?.layouts, layout_defaults());
	const failing = make_rig({
		fetch_json: async () =>
		{
			throw new Error("offline");
		},
	});

	assert.equal(await failing.ui.load(), null);
	assert.equal(failing.ui.cur(), 0);
});

test("B8 the direction is auto by default (taller than wide = top to"
	+ " bottom); cycle_stack steps auto, side, vertical, auto on the current"
	+ " layout only; fit follows a resize and fits the radar square",
async () =>
{
	/* 1. auto by the shape; a setting wins over it */
	assert.equal(layout_is_vertical(undefined, 1700, 800), false);
	assert.equal(layout_is_vertical(undefined, 450, 1300), true);
	assert.equal(layout_is_vertical(undefined, 800, 800), false);
	assert.equal(layout_is_vertical(false, 450, 1300), false);
	assert.equal(layout_is_vertical(true, 1700, 800), true);

	/* 2. the cycle, on one layout only; reset brings back auto */
	const rig = make_rig();
	const main = rig.page.main;
	const steps: string[] = [];

	main.clientWidth = 450;
	main.clientHeight = 1300;
	rig.ui.switch_to(1);
	for (let i = 0; i < 3; i++)
	{
		steps.push(`${rig.ui.stack()} ${rig.ui.vertical()}`);
		rig.ui.cycle_stack();
	}
	assert.deepEqual(steps, ["auto true", "side false", "vertical true"]);
	assert.equal(rig.ui.stack(), "auto");
	rig.ui.cycle_stack();
	rig.ui.switch_to(0);
	assert.equal(rig.ui.stack(), "auto");
	rig.ui.switch_to(1);
	assert.equal(rig.ui.stack(), "side");
	rig.ui.reset_current();
	assert.equal(rig.ui.stack(), "auto");

	/* 3. saved settings load; auto is saved as no field */
	const saved = make_rig({}, {
		cur: 2, layouts: [null, { vertical: false }, { vertical: true }],
	});

	await saved.ui.load();
	assert.equal(saved.ui.stack(), "vertical");
	saved.ui.switch_to(1);
	assert.equal(saved.ui.stack(), "side");
	saved.ui.switch_to(0);
	assert.equal(saved.ui.stack(), "auto");
	assert.ok(!("vertical" in layout_defaults()[0]));

	/* 4. the side: cross size of a line, capped at half its length */
	assert.equal(layout_square_px(false, 1700, 150), 150);
	assert.equal(layout_square_px(false, 200, 150), 100);
	assert.equal(layout_square_px(true, 400, 1000), 400);
	assert.equal(layout_square_px(true, 1700, 800), 400);
	assert.equal(layout_square_px(false, 1700, 300, 2), 150);
	assert.equal(layout_square_px(true, 1200, 1000, 3), 400);

	/* 5. fit: a resize across the square shape turns auto around, and the
		radar gets the side as its width and height */
	const radar = rig.page.el("radar");

	main.clientWidth = 1700;
	main.clientHeight = 150;
	rig.ui.fit();
	assert.ok(!main.classes.has("vertical"));
	assert.deepEqual([radar.style.width, radar.style.height],
		["150px", "150px"]);
	main.clientWidth = 420;
	main.clientHeight = 1200;
	rig.ui.fit();
	assert.ok(main.classes.has("vertical"));
	assert.deepEqual([radar.style.width, radar.style.height],
		["420px", "420px"]);
});

test("B9 cycle_lines steps 1 2 3 4 1; the shown modules are dealt into the"
	+ " lines in slot order, as evenly as they go, never an empty line; hidden"
	+ " slots ride along; unused lines are off", () =>
{
	/* 1. the shares */
	assert.deepEqual(layout_line_sizes(7, 3), [3, 2, 2]);
	assert.deepEqual(layout_line_sizes(12, 3), [4, 4, 4]);
	assert.deepEqual(layout_line_sizes(8, 2), [4, 4]);
	assert.deepEqual(layout_line_sizes(2, 4), [1, 1]);
	assert.deepEqual(layout_line_sizes(0, 3), [0]);
	assert.deepEqual(layout_line_sizes(5, 1), [5]);

	/* 2. the cycle: 1 is saved as no field */
	const rig = make_rig();
	const seen: number[] = [];

	for (let i = 0; i < 4; i++)
	{
		rig.ui.cycle_lines();
		seen.push(rig.ui.lines());
	}
	assert.deepEqual(seen, [2, 3, 4, 1]);
	assert.ok(!("lines" in layout_defaults()[0]));

	/* 3. mix outside nerd mode, 3 lines: 8 shown as 3 3 2; track and chain
		(nerd-only, hidden) ride in the last line */
	rig.ui.cycle_lines();
	rig.ui.cycle_lines();
	rig.ui.apply();
	const ids = (i: number): string[] =>
		rig.page.lines[i].children.map((c) => c.id);

	assert.deepEqual(ids(0), ["spec", "radar", "loud"]);
	assert.deepEqual(ids(1), ["rhythm", "tone", "bal"]);
	assert.deepEqual(ids(2), ["stereo", "harm", "track", "chain"]);
	assert.deepEqual(ids(3), []);
	assert.deepEqual(rig.page.lines.map((l) => l.classes.has("off")),
		[false, false, false, true]);

	/* 4. back to one line: all in #line0 again */
	rig.ui.cycle_lines();
	rig.ui.cycle_lines();
	rig.ui.apply();
	assert.equal(ids(0).length, 10);
	assert.deepEqual(rig.page.lines.map((l) => l.classes.has("off")),
		[false, true, true, true]);

	/* 5. the radar square counts the lines in use: 2 rows of a 150 px main */
	rig.ui.cycle_lines();
	rig.page.main.clientWidth = 1700;
	rig.page.main.clientHeight = 300;
	rig.ui.fit();
	assert.equal(rig.page.el("radar").style.height, "150px");
});

test("B12 a line that cannot hold its modules is dealt into more lines; a"
	+ " crowded one too while the lines stay 180 px high; the square gives"
	+ " way to the others of its line", () =>
{
	/* 1. the lines: side by side a module needs 137 px and reads well from
		170; a line more only while each stays 180 px high, unless they do
		not fit at all */
	const room = (along: number, across: number) =>
		({ along, across, min_px: 137, easy_px: 170 });

	assert.equal(layout_lines_needed(8, 1, room(1920, 400)), 1, "240 each");
	assert.equal(layout_lines_needed(13, 1, room(1920, 400)), 2, "147 each");
	assert.equal(layout_lines_needed(13, 1, room(1920, 300)), 1, "low lines");
	assert.equal(layout_lines_needed(13, 1, room(1366, 300)), 2, "105: no fit");
	assert.equal(layout_lines_needed(13, 3, room(1920, 400)), 3, "its own");
	assert.equal(layout_lines_needed(13, 1, room(300, 400)), 4, "the most");
	assert.equal(layout_lines_needed(13, 1, room(0, 0)), 1, "no size yet");
	/* 2. the square: what 5 others leave of 1000 px, at least 137, at most
		the side it has alone */
	assert.equal(layout_square_room(400, 5, 1000), 315);
	assert.equal(layout_square_room(200, 5, 1000), 200);
	assert.equal(layout_square_room(400, 7, 1000), 137);
	assert.equal(layout_square_room(400, 5, 0), 400);
	/* 3. on the page: mix in nerd mode shows 10; 1400 x 400 is 140 each,
		so two lines of 5, and fit deals again when the size changes */
	const rig = make_rig({ view: { ...fake_view(), nerd_level: () => 1 },
		player: { ...fake_player(), ee_active: () => true } });
	const main = rig.page.main as unknown as
		{ clientWidth: number; clientHeight: number };
	const used = (): number =>
		rig.page.lines.filter((l) => !l.classes.has("off")).length;

	main.clientWidth = 1400;
	main.clientHeight = 400;
	rig.ui.apply();
	assert.equal(used(), 2);
	assert.equal(rig.page.lines[0].children.length, 5);
	main.clientWidth = 2000;
	rig.ui.fit();
	assert.equal(used(), 1, "200 each: one line again");
	/* 4. 1400 x 300: one line (two would be 150 high); the radar has what
		the 9 others leave, 1400 - 9 * 137 */
	main.clientWidth = 1400;
	main.clientHeight = 300;
	rig.ui.fit();
	assert.equal(used(), 1);
	assert.equal(rig.page.el("radar").style.width, "167px");
});

test("B13 with the radar's map on, fit makes its box longer by half along"
	+ " the free direction of its line, as far as the others of the line"
	+ " keep their least size; off, a square as before", () =>
{
	/* 1. the map on or off as the test says */
	const map = { on: true };
	const rig = make_rig({
		view: { ...fake_view(), radar_map: () => map.on },
	});
	const main = rig.page.main;
	const radar = rig.page.el("radar");
	const box = (w: number, h: number): string[] =>
	{
		main.clientWidth = w;
		main.clientHeight = h;
		rig.ui.fit();
		return [radar.style.width, radar.style.height];
	};

	/* 2. top to bottom: the side across, one and a half sides down */
	assert.deepEqual(box(420, 1200), ["420px", "630px"]);
	/* 3. side by side: one and a half sides along, the side across */
	assert.deepEqual(box(1700, 150), ["225px", "150px"]);
	/* 4. off: the squares of B8 */
	map.on = false;
	assert.deepEqual(box(420, 1200), ["420px", "420px"]);
	assert.deepEqual(box(1700, 150), ["150px", "150px"]);

	/* 5. a crowded line (B12, 1400 x 300, 9 others): the long side is what
		the others leave, 1400 - 9 * 137 = 167, the side 167 / 1.5 */
	const crowd = make_rig({
		view: { ...fake_view(), nerd_level: () => 1, radar_map: () => true },
		player: { ...fake_player(), ee_active: () => true },
	});

	crowd.page.main.clientWidth = 1400;
	crowd.page.main.clientHeight = 300;
	crowd.ui.fit();
	const st = crowd.page.el("radar").style;

	assert.deepEqual([st.width, st.height], ["167px", "111px"]);
});
