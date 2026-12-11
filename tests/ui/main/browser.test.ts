// ui/main.ts in a real browser (TS-7): the page the server serves, in headless
// Chromium over tests/ui/cdp.ts, with the server on the golden shims (fake
// pw-*, busctl, gdbus; a temp HOME), so nothing touches the real session.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { TestContext } from "node:test";
import
{
	layout_line_sizes, layout_square_px, layout_square_room,
} from "../../../ui/layout/index.ts";
import { TILE_IDS } from "../../../ui/page/index.ts";
import { base_scenario, mpris } from "../../golden/server_fixtures.ts";
import { start_rig, stop_rig } from "../../golden/server_harness.ts";
import type { t_rig } from "../../golden/server_harness.ts";
import
{
	cdp_call, cdp_click, cdp_close, cdp_close_page, cdp_eval, cdp_key,
	cdp_drag, cdp_launch, cdp_open, cdp_wait,
} from "../cdp.ts";
import type { t_browser, t_page } from "../cdp.ts";

/* 2 s of digital silence (48 kHz stereo f32), then the stream stays open */
const SILENCE_BYTES = 2 * 48000 * 2 * 4;
const HOLD_MS = 120_000;
/* the frames the page ran, counted from before its first script */
const COUNT_FRAMES = `
	window.__frames = 0;
	const raf = window.requestAnimationFrame.bind(window);
	window.requestAnimationFrame = (fn) =>
		raf((ts) => { window.__frames++; fn(ts); });`;
/* the canvases of everything shown, as [name, width, height] */
const SHOWN_SIZES = `[...document.querySelectorAll("#main .mod")]
	.filter((m) => getComputedStyle(m).display !== "none")
	.map((m) => [m.dataset.m, m.querySelector("canvas")])
	.concat([["lane", laneCv]])
	.map(([id, c]) => [id, c.width, c.height])`;

/* the server and the browser; set once by `before` */
const held: { rig: t_rig | null; browser: t_browser | null } =
	{ rig: null, browser: null };

function sleep(ms: number): Promise<void>
{
	return new Promise((r) => setTimeout(r, ms));
}

/*
 * A fresh tab on the page, settled: the layout file is read and applied.
 * It closes when the test ends (a tab holds 2 of the 6 connections a host
 * gets: the events and the capture).
 */
async function open_page(t: TestContext): Promise<t_page>
{
	const url = `http://127.0.0.1:${held.rig?.port}/`;
	const page = await cdp_open(held.browser!, url, COUNT_FRAMES);

	t.after(() => cdp_close_page(page));
	await cdp_wait(page, "document.querySelectorAll('#main .mod').length > 0");
	return page;
}

/* the errors of a page, without the one every Linux page has */
function unexpected(page: t_page): string[]
{
	/* /win is Windows only: on Linux it is 404 (server/win B5) */
	return page.errors.filter((e) => !/status of 404.*\/win$/.test(e));
}

before(async () =>
{
	const scenario = {
		...base_scenario(),
		mpris: mpris("Paused", 42000000),
		pcm_bytes: new Array(SILENCE_BYTES).fill(0),
		record_keep_ms: HOLD_MS,
	};

	held.rig = await start_rig(scenario);
	held.browser = await cdp_launch();
});
after(() =>
{
	if (held.browser)
		cdp_close(held.browser);
	if (held.rig)
		stop_rig(held.rig);
});

test(
	"B1 When the page loads, then there is no console error or exception; " +
	"the only failed load is the Linux /win 404",
	async (t) =>
{
	const page = await open_page(t);

	await sleep(500);
	assert.deepEqual(unexpected(page), []);
	assert.equal(page.errors.length, 1, page.errors.join("\n"));
});

test(
	"B2 Every tile id has its section; every shown module, the spectrogram, " +
	"the radar and the lane have a canvas sized to their box",
	async (t) =>
{
	const page = await open_page(t);
	const ids = await cdp_eval<string[]>(page,
		"[...document.querySelectorAll('.mod.tile')].map((m) => m.dataset.m)");
	const sizes = await cdp_eval<[string, number, number][]>(page,
		`(${SHOWN_SIZES})`);
	const names = sizes.map(([id]) => id);

	assert.deepEqual([...ids].sort(), [...TILE_IDS].sort());
	for (const id of ["spec", "radar", "lane", "loud"])
		assert.ok(names.includes(id), `${id} is shown: ${names}`);
	for (const [id, w, h] of sizes)
		assert.ok(w > 10 && h > 10, `${id} canvas is ${w}x${h}`);
});

test(
	"B3 ? opens the help, its cards side by side with nothing spilling out " +
	"of one, and ? closes it; n turns nerd mode on, which shows the track " +
	"and chain tiles",
	async (t) =>
{
	const page = await open_page(t);
	const help_on = "document.getElementById('help').classList.contains('on')";
	const shown = (id: string): string =>
		`getComputedStyle(document.getElementById('t-${id}')).display`
		+ " !== 'none'";

	await cdp_key(page, "?");
	await cdp_wait(page, help_on);
	/* every card's rows fit its width; the cards do not overlap */
	assert.equal(await cdp_eval(page, `(() => {
		const cards = [...document.querySelectorAll('#help section')];
		const boxes = cards.map((c) => c.getBoundingClientRect());
		const spill = cards.some((c) => c.scrollWidth > c.clientWidth + 1);
		const cross = boxes.some((a, i) => boxes.some((b, j) => i < j
			&& a.left < b.right - 1 && b.left < a.right - 1
			&& a.top < b.bottom - 1 && b.top < a.bottom - 1));
		return cards.length + (spill ? ' spill' : '') + (cross ? ' cross' : '');
	})()`), "5");
	await cdp_key(page, "?");
	await cdp_wait(page, `!${help_on}`);
	assert.equal(await cdp_eval(page, shown("track")), false);
	await cdp_key(page, "n");
	await cdp_wait(page, "app.classList.contains('nerd')");
	await cdp_wait(page, `${shown("track")} && ${shown("chain")}`);
	assert.deepEqual(unexpected(page), []);
});

test(
	"B4 A right click on a tile opens the menu with its items; Escape " +
	"closes it",
	async (t) =>
{
	const page = await open_page(t);
	const box = await cdp_eval<{ x: number; y: number }>(page,
		`(() => { const r = document.getElementById("t-loud")
			.getBoundingClientRect();
		return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
	const menu_on = "document.getElementById('ctx').classList.contains('on')";

	await cdp_click(page, box.x, box.y, "right");
	await cdp_wait(page, menu_on);
	assert.ok(await cdp_eval<number>(page,
		"document.querySelectorAll('#ctx .it').length") > 3);
	await cdp_key(page, "Escape");
	await cdp_wait(page, `!${menu_on}`);
	assert.deepEqual(unexpected(page), []);
});

test(
	"B5 When the player is paused and the capture is silent, then the page " +
	"settles to 0 animation frames (decision 007)",
	async (t) =>
{
	const page = await open_page(t);

	/* 1. the silence gate (1 s) and the glides settle; then 3 s, no input */
	await sleep(4000);
	const start = await cdp_eval<number>(page, "window.__frames");

	await sleep(3000);
	const frames = await cdp_eval<number>(page, "window.__frames") - start;

	assert.equal(frames, 0, `${frames} frames in 3 s of idle`);
});

test(
	"B6 The page's own writes pass the server's Origin check: a PUT of the " +
	"layout from the page answers 200",
	async (t) =>
{
	const page = await open_page(t);
	const status = await cdp_eval<number>(page, `fetch("/layout", {
		method: "PUT", headers: { "content-type": "application/json" },
		body: JSON.stringify({ cur: 0, layouts: [] }),
	}).then((r) => r.status)`);

	assert.equal(status, 200);
});

/* the geometry of #main, its first line, the radar and the loudness tile */
const GEOM = `(() => {
	const main = document.getElementById("main");
	const line = document.getElementById("line0");
	const radar = document.getElementById("radarWrap");
	const loud = document.getElementById("t-loud");
	return {
		line_dir: getComputedStyle(line).flexDirection,
		main_w: main.clientWidth, main_h: main.clientHeight,
		radar_w: radar.offsetWidth, radar_h: radar.offsetHeight,
		loud_w: loud.offsetWidth, loud_h: loud.offsetHeight,
		lines: [...main.querySelectorAll(":scope > .line")].filter((l) =>
			getComputedStyle(l).display !== "none")
			.map((l) => l.querySelectorAll(".mod:not(.off)").length),
	};
})()`;
type t_geom =
{
	line_dir: string; main_w: number; main_h: number;
	radar_w: number; radar_h: number; loud_w: number; loud_h: number;
	lines: number[];
};

/*
 * A layout key pressed before the page has read layout.json is undone by
 * the load: wait for GET /layout to answer, then for the apply after it.
 */
async function layout_loaded(page: t_page): Promise<void>
{
	await cdp_wait(page, "performance.getEntriesByType('resource')"
		+ ".some((e) => e.name.endsWith('/layout'))");
	await sleep(200);
}

/* a css size, within the pixel that rounding can move it */
function near(got: number, want: number, what: string): void
{
	assert.ok(Math.abs(got - want) <= 1, `${what}: ${got}, want ${want}`);
}

/* every shown canvas is sized to a real box */
async function assert_canvases(page: t_page): Promise<void>
{
	for (const [id, w, h] of await cdp_eval<[string, number, number][]>(
		page, `(${SHOWN_SIZES})`))
		assert.ok(w > 10 && h > 10, `${id} canvas is ${w}x${h}`);
}

/* the page's viewport: w x h css px, or the window's own size (null) */
async function viewport(
	page: t_page, size: { w: number; h: number } | null): Promise<void>
{
	if (!size)
	{
		await cdp_call(page.browser, "Emulation.clearDeviceMetricsOverride",
			{}, page.session);
		return;
	}
	await cdp_call(page.browser, "Emulation.setDeviceMetricsOverride", {
		width: size.w, height: size.h, deviceScaleFactor: 1, mobile: false,
	}, page.session);
}

test(
	"B7 auto: a tall window stacks top to bottom with no key (one column, " +
	"each tile as wide as #main, the radar a square of the main width), a " +
	"wide one side by side; v forces side by side, then top to bottom, " +
	"then auto again",
	async (t) =>
{
	const page = await open_page(t);
	const is_vertical = "main.classList.contains('vertical')";

	await layout_loaded(page);
	/* 1. the wide window (1700 x 800): side by side */
	assert.equal(await cdp_eval<boolean>(page, is_vertical), false);

	/* 2. tall: top to bottom by itself */
	await viewport(page, { w: 450, h: 1300 });
	await cdp_wait(page, is_vertical);
	await sleep(300);
	const v = await cdp_eval<t_geom>(page, GEOM);
	const side = Math.round(Math.min(v.main_w, v.main_h / 2));

	assert.equal(v.line_dir, "column");
	assert.equal(v.loud_w, v.main_w);
	near(v.radar_w, side, "radar width");
	near(v.radar_h, side, "radar height");
	await assert_canvases(page);

	/* 3. v: side by side even though tall; v: top to bottom; v: auto */
	await cdp_key(page, "v");
	await cdp_wait(page, `!${is_vertical}`);
	await sleep(300);
	const h = await cdp_eval<t_geom>(page, GEOM);

	/* a row of 450 px cannot hold the modules: they are dealt into more
		rows (ui/layout B12), and the radar is a square of one row, of half
		the width, or of what the others of its row leave, the least */
	const alone = layout_square_px(false, h.main_w, h.main_h, h.lines.length);

	assert.equal(h.line_dir, "row");
	assert.ok(h.lines.length > 1, `rows: ${h.lines}`);
	near(h.radar_h, layout_square_room(alone, h.lines[0] - 1, h.main_w),
		"radar height");
	await cdp_key(page, "v");
	await cdp_wait(page, is_vertical);
	await cdp_key(page, "v");
	await sleep(100);
	assert.equal(await cdp_eval<boolean>(page, is_vertical), true);

	/* 4. wide again: auto goes side by side; auto is saved (300 ms) for
		the tests after this one */
	await viewport(page, null);
	await cdp_wait(page, `!${is_vertical}`);
	await sleep(500);
	const wide = await cdp_eval<t_geom>(page, GEOM);

	const room = layout_square_room(
		layout_square_px(false, wide.main_w, wide.main_h, wide.lines.length),
		wide.lines[0] - 1, wide.main_w);

	near(wide.radar_h, room, "radar height");
	near(wide.radar_w, room, "radar width");
	assert.deepEqual(unexpected(page), []);
});

test(
	"B8 g deals the shown modules into 2 rows, the radar a square of one " +
	"row; vertical, 3 columns; g back to 1 line",
	async (t) =>
{
	const page = await open_page(t);

	await layout_loaded(page);
	/* 1. two rows (nerd mode may be on from B3: the shown count decides),
		each about half the height of #main */
	await cdp_key(page, "g");
	await cdp_wait(page, "!line1.classList.contains('off')");
	await sleep(300);
	const two = await cdp_eval<t_geom>(page, GEOM);

	const n = two.lines.reduce((a, b) => a + b, 0);

	assert.deepEqual(two.lines, layout_line_sizes(n, 2));
	assert.ok(Math.abs(two.loud_h - two.main_h / 2) < 30, `${two.loud_h}`);
	near(two.radar_h, two.main_h / 2, "radar height");
	await assert_canvases(page);

	/* 2. three columns, top to bottom (v: auto -> side -> top to bottom) */
	await cdp_key(page, "g");
	await cdp_key(page, "v");
	await cdp_key(page, "v");
	await cdp_wait(page, "main.classList.contains('vertical')");
	await sleep(300);
	const cols = await cdp_eval<t_geom>(page, GEOM);

	assert.deepEqual(cols.lines, layout_line_sizes(n, 3));
	assert.ok(Math.abs(cols.loud_w - cols.main_w / 3) < 30, `${cols.loud_w}`);
	await assert_canvases(page);

	/* 3. back to auto and one row (4 -> 1), saved for the tests after */
	await cdp_key(page, "v");
	await cdp_key(page, "g");
	await cdp_key(page, "g");
	await cdp_wait(page, "line1.classList.contains('off')");
	await sleep(500);
	assert.deepEqual((await cdp_eval<t_geom>(page, GEOM)).lines, [n]);
	assert.deepEqual(unexpected(page), []);
});

/* the box of an element on the page, css px */
const BOX = (id: string): string => `(() => {
	const r = document.getElementById("${id}").getBoundingClientRect();
	return { l: r.left, t: r.top, w: r.width, h: r.height };
})()`;
type t_box = { l: number; t: number; w: number; h: number };

test(
	"B9 drag a module's centre onto another: it is carried (held, still " +
	"drawn), the grid shows, the two trade cells; an edge drag resizes; " +
	"R deals again (decision 012)",
	async (t) =>
{
	/* 1. one row; the loudness tile's left edge, 3 units to the left
		(into the radar, the one with room): the layout becomes a board
		(decision 012) */
	const page = await open_page(t);

	await layout_loaded(page);
	const unit = (await cdp_eval<number>(page, "main.clientWidth")) / 24;
	const loud0 = await cdp_eval<t_box>(page, BOX("t-loud"));
	const edge: [number, number] = [loud0.l + 3, loud0.t + 40];

	await cdp_drag(page, edge, [edge[0] - 3 * unit, edge[1]]);
	await sleep(400);
	const spec1 = await cdp_eval<t_box>(page, BOX("specWrap"));
	const loud1 = await cdp_eval<t_box>(page, BOX("t-loud"));

	assert.equal(await cdp_eval<boolean>(page,
		"main.classList.contains('grid')"), true);
	assert.ok(loud1.w > loud0.w + unit, `${loud0.w} -> ${loud1.w}`);

	/* 2. carried: held and following, the grid and the landing cell show,
		the spectrogram still has its canvas */
	const mid = (b: t_box): [number, number] =>
		[b.l + b.w / 2, b.t + b.h / 2];

	await cdp_drag(page, mid(spec1), mid(loud1), async () =>
	{
		const st = await cdp_eval<{
			held: boolean; overlay: boolean; ghost: boolean; canvas: number;
		}>(page, `({
			held: specWrap.classList.contains("held"),
			overlay: gridOverlay.classList.contains("on"),
			ghost: gridGhost.classList.contains("on"),
			canvas: document.getElementById("spec").width,
		})`);

		assert.deepEqual({ ...st, canvas: st.canvas > 10 },
			{ held: true, overlay: true, ghost: true, canvas: true });
	});
	await sleep(400);

	/* 3. let go: the two traded cells */
	const spec2 = await cdp_eval<t_box>(page, BOX("specWrap"));
	const loud2 = await cdp_eval<t_box>(page, BOX("t-loud"));

	assert.equal(await cdp_eval<boolean>(page,
		"specWrap.classList.contains('held')"), false);
	assert.ok(Math.abs(spec2.l - loud1.l) < 2, `${spec2.l} vs ${loud1.l}`);
	assert.ok(Math.abs(loud2.l - spec1.l) < 2, `${loud2.l} vs ${spec1.l}`);
	assert.ok(Math.abs(spec2.w - loud1.w) < 2, "it took the cell's size");
	await assert_canvases(page);

	/* 5. R: back to the dealt default, for the tests after */
	await cdp_key(page, "R");
	await cdp_wait(page, "!main.classList.contains('grid')");
	await sleep(400);
	assert.deepEqual(unexpected(page), []);
});
