// Tests of ui/layout, one per behaviour of its CONTRACT.md (PROOF-2).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import type { t_slot } from "../../../shared/index.ts";
import { fake_player, fake_view } from "../../support/ui_fakes.ts";
import type { t_layout_deps, t_layout_ui } from "../../../ui/layout/index.ts";
import
{
	layout_create, layout_defaults, layout_sanitize,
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
	+ " first known one stays; widths are limited to 0.3..4; nerd is kept"
	+ " only when truthy", () =>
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
	+ " times the slot width times 3 at depth 2; the radar is always square",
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

	/* 1. order and parking */
	assert.deepEqual(rig.page.main.children.map((c) => c.id),
		ids_of(mix));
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
		assert.equal(rig.changes.length, 6);
		assert.equal(rig.ui.move_focused(0, 1), 1);
		assert.equal(rig.changes.length, 7);

		/* 2. an edit that changes nothing does not */
		assert.equal(rig.ui.move_focused(0, -1), 0);
		rig.ui.remove_at(-1);
		rig.ui.scale_width(99, 1.2);
		rig.ui.toggle_nerd_only(99);
		rig.ui.move_slot("spec", "spec", true);
		assert.equal(rig.changes.length, 7);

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
