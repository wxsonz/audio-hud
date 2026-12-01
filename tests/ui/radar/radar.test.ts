// Tests of ui/radar, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { radar_create } from "../../../ui/radar/index.ts";
import type { t_radar_deps, t_radar_ui } from "../../../ui/radar/index.ts";
import type { t_feed_view, t_theme_view } from "../../../shared/ui_context.ts";
import { RADAR_BANDS } from "../../../shared/index.ts";
import {
	fake_canvas, fake_feed, fake_surface, fake_theme, fake_view,
} from "../../support/ui_fakes.ts";

/* a radar on fakes: square canvases of `side` device px at ratio 1 */
function radar_rig(side: number, feed: t_feed_view, theme: t_theme_view)
{
	/* 1. the two canvases, each logging what it is given */
	const trail: string[] = [];
	const bg: string[] = [];
	const canvas = fake_canvas(side, side, trail);
	const bg_canvas = fake_canvas(side, side, bg);

	/* 2. the deps and the drawer */
	const deps: t_radar_deps = {
		canvas,
		bg_canvas,
		ctx: canvas.getContext("2d") as CanvasRenderingContext2D,
		surface: fake_surface(1),
		theme,
		feed,
		view: fake_view(),
	};
	const ui: t_radar_ui = radar_create(deps);

	return { ui, trail, bg };
}

/* a feed where only band 3 sounds: dead centre (front), at -36 dB */
function one_band_feed(): t_feed_view
{
	const lev = new Float32Array(RADAR_BANDS).fill(-120);
	const x = new Float32Array(RADAR_BANDS);
	const y = new Float32Array(RADAR_BANDS);

	lev[3] = -36;
	y[3] = 1;
	const radar = { x, y, lev };

	return { ...fake_feed(), radar: () => radar };
}

test("B1 Each frame fades the old trail with destination-out at ease(dt, 0.16), then draws each band above 1 px as an arc", () => // style-ok: full title of the CONTRACT behaviour
{
	const { ui, trail } = radar_rig(200, one_band_feed(), fake_theme());

	ui.draw(0, 0.1);

	const fade = 1 - Math.exp(-0.1 / 0.16);

	assert.deepEqual(trail.slice(0, 4), [
		"globalCompositeOperation = destination-out",
		`fillStyle = rgba(0,0,0,${fade})`,
		"fillRect(0, 0, 200, 200)",
		"globalCompositeOperation = source-over",
	]);
	/* the square is 200 px: radius 84, band 3 at half of it, so 42 */
	const arcs = trail.filter((line) => line.startsWith("arc("));

	assert.equal(arcs.length, 1);
	assert.ok(arcs[0].startsWith("arc(100, 100, 42, "), arcs[0]);
});

test("B2 With the stereo palette the arc colour is dir_rgb(x, y), else the band's frequency colour", () => // style-ok: full title of the CONTRACT behaviour
{
	/* 1. stereo: the colour of the direction, rounded down per channel */
	const stereo = {
		...fake_theme(),
		palette_name: () => "stereo",
		dir_rgb: () => new Float64Array([10.7, 20.2, 30.9]),
	};
	const st = radar_rig(200, one_band_feed(), stereo);

	st.ui.draw(0, 0.1);
	assert.ok(
		st.trail.includes("strokeStyle = rgb(10,20,30)"), st.trail.join("\n"));

	/* 2. any other palette: the theme's colour of the band */
	const colours = Array.from({ length: RADAR_BANDS }, (_, b) => `band${b}`);
	const other = {
		...fake_theme(),
		palette_name: () => "theme",
		band_colors: () => colours,
	};
	const ot = radar_rig(200, one_band_feed(), other);

	ot.ui.draw(0, 0.1);
	assert.ok(ot.trail.includes("strokeStyle = band3"), ot.trail.join("\n"));
});

test("B3 The background has rings at -54 -42 -30 -18 -6 dB, 8 spokes, and the FRONT / BACK / L / R labels (short labels under 260 css px)", () => // style-ok: full title of the CONTRACT behaviour
{
	/* 1. a big square (300 px): ring labels and the long words */
	const big = radar_rig(300, one_band_feed(), fake_theme());

	big.ui.resize();
	const rings = big.bg.filter((line) => line.startsWith("arc(150, 150, "));
	const spokes = big.bg.filter((line) => line.startsWith("lineTo("));

	assert.equal(rings.length, 5);
	assert.equal(spokes.length, 8);
	for (const db of [-54, -42, -30, -18, -6])
		assert.ok(big.bg.some((line) => line.startsWith(`fillText(${db}, `)));
	assert.ok(big.bg.some((line) =>
		line.startsWith("fillText(FRONT · mono / in phase, ")));
	assert.ok(big.bg.some((line) =>
		line.startsWith("fillText(BACK · out of phase, ")));

	/* 2. a small square (200 px): no ring labels, the short words */
	const small = radar_rig(200, one_band_feed(), fake_theme());

	small.ui.resize();
	assert.ok(!small.bg.some((line) => line.startsWith("fillText(-54, ")));
	assert.ok(small.bg.some((line) => line.startsWith("fillText(FRONT, ")));
	assert.ok(small.bg.some((line) => line.startsWith("fillText(BACK, ")));
});

test("B4 readout(x, y) names the nearest arc within 14 px: Hz · centre | n° L/R · phase · dB, else the explanation text", () => // style-ok: full title of the CONTRACT behaviour
{
	const { ui } = radar_rig(200, one_band_feed(), fake_theme());

	/* 1. on the arc of band 3: its frequency (28 Hz), centre, phase, level */
	assert.equal(
		ui.readout(100, 58),
		"28Hz · centre · phase +1.00 · -36.0 dB");
	/* 2. 14 px away is not within reach: the explanation */
	assert.equal(
		ui.readout(100, 72),
		"radar · angle = where a band sits (front = mono, sides = "
		+ "panned, back = out of phase) · radius = level");
	assert.equal(ui.readout(0, 0).startsWith("radar · angle"), true);
});

test("B5 radar_display() is not used here: the trail itself is the smoothing", () => // style-ok: full title of the CONTRACT behaviour
{
	/* 1. a feed whose eased copy throws if anything reads it */
	const feed = {
		...one_band_feed(),
		radar_display: () =>
		{
			throw new Error("radar_display was read");
		},
	};
	const { ui, trail } = radar_rig(200, feed, fake_theme());

	/* 2. the frame and the hover both work from the raw radar */
	ui.draw(0, 0.1);
	assert.equal(trail.filter((line) => line.startsWith("arc(")).length, 1);
	assert.equal(
		ui.readout(100, 58), "28Hz · centre · phase +1.00 · -36.0 dB");
});
