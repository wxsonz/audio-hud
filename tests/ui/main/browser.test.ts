// ui/main.ts in a real browser (TS-7): the page the server serves, in headless
// Chromium over tests/ui/cdp.ts, with the server on the golden shims (fake
// pw-*, busctl, gdbus; a temp HOME), so nothing touches the real session.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { TestContext } from "node:test";
import { TILE_IDS } from "../../../ui/page/index.ts";
import { base_scenario, mpris } from "../../golden/server_fixtures.ts";
import { start_rig, stop_rig } from "../../golden/server_harness.ts";
import type { t_rig } from "../../golden/server_harness.ts";
import
{
	cdp_click, cdp_close, cdp_close_page, cdp_eval, cdp_key, cdp_launch,
	cdp_open, cdp_wait,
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
	"B3 ? opens the help and ? closes it; n turns nerd mode on, which shows " +
	"the track and chain tiles",
	async (t) =>
{
	const page = await open_page(t);
	const help_on = "document.getElementById('help').classList.contains('on')";
	const shown = (id: string): string =>
		`getComputedStyle(document.getElementById('t-${id}')).display`
		+ " !== 'none'";

	await cdp_key(page, "?");
	await cdp_wait(page, help_on);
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
