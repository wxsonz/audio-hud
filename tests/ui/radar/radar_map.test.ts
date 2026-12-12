// Tests of the radar's left–right map, one per behaviour of ui/radar's
// CONTRACT.md (PROOF-2): the cut of the canvas, the dashes, the background,
// the readout and the resize with the map on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { radar_create } from "../../../ui/radar/index.ts";
import type { t_radar_ui } from "../../../ui/radar/index.ts";
import type { t_feed_view } from "../../../shared/ui_context.ts";
import { RADAR_BANDS } from "../../../shared/index.ts";
import {
	fake_canvas, fake_feed, fake_surface, fake_theme, fake_view,
} from "../../support/ui_fakes.ts";

type t_band = { b: number; x: number; y: number; lev: number };

type t_rig =
{
	ui: t_radar_ui;
	trail: string[];
	bg: string[];
	canvas: HTMLCanvasElement;
	bg_canvas: HTMLCanvasElement;
};

/* the 200 x 300 canvas: the square on top, the map 200 x 100 under it, so
	the plot runs from 6 to 194 across and from 212 to 296 down */
const LEFT = 6;
const WIDE = 188;
const BOTTOM = 296;
const ROW = 84 / RADAR_BANDS;

/* a radar on fakes, canvases w x h device px at ratio 1, the map on or off;
	each band has its own colour `band<b>` */
function map_rig(w: number, h: number, feed: t_feed_view, on = true): t_rig
{
	/* 1. the two canvases, each logging what it is given */
	const trail: string[] = [];
	const bg: string[] = [];
	const canvas = fake_canvas(w, h, trail);
	const bg_canvas = fake_canvas(w, h, bg);
	const colours = Array.from({ length: RADAR_BANDS }, (_, b) => `band${b}`);

	/* 2. the drawer, with the view's map setting */
	const ui = radar_create({
		canvas,
		bg_canvas,
		ctx: canvas.getContext("2d") as CanvasRenderingContext2D,
		surface: fake_surface(1),
		theme: { ...fake_theme(), band_colors: () => colours },
		feed,
		view: { ...fake_view(), radar_map: () => on },
	});

	return { ui, trail, bg, canvas, bg_canvas };
}

/* a feed where only the given bands sound */
function bands_feed(bands: t_band[]): t_feed_view
{
	const lev = new Float32Array(RADAR_BANDS).fill(-120);
	const x = new Float32Array(RADAR_BANDS);
	const y = new Float32Array(RADAR_BANDS);

	for (const band of bands)
	{
		lev[band.b] = band.lev;
		x[band.b] = band.x;
		y[band.b] = band.y;
	}
	const radar = { x, y, lev };

	return { ...fake_feed(), radar: () => radar };
}

/* band 3 dead centre (front) at -36 dB, as in radar.test.ts */
function front_feed(): t_feed_view
{
	return bands_feed([{ b: 3, x: 0, y: 1, lev: -36 }]);
}

/* the numbers of a logged call such as `fillRect(1, 2, 3, 4)` */
function args_of(line: string): number[]
{
	return line.slice(line.indexOf("(") + 1, -1).split(", ").map(Number);
}

type t_dash = { alpha: number; style: string; rects: number[][] };

/* the map's dashes as drawn after its own fade: alpha, colour and boxes */
function map_dashes(trail: string[]): t_dash[]
{
	/* 1. what follows the map's fade (the last destination-out, 4 lines) */
	const at = trail.lastIndexOf("globalCompositeOperation = destination-out");
	const out: t_dash[] = [];

	/* 2. a dash starts at its alpha; its colour and boxes follow */
	for (const line of trail.slice(at + 4))
	{
		if (line.startsWith("globalAlpha = "))
			out.push({ alpha: Number(line.slice(14)), style: "", rects: [] });
		else if (line.startsWith("fillStyle = "))
			out[out.length - 1].style = line.slice(12);
		else if (line.startsWith("fillRect("))
			out[out.length - 1].rects.push(args_of(line));
	}
	return out.filter((d) => d.rects.length > 0);
}

function near(got: number[], want: number[]): void
{
	assert.equal(got.length, want.length, `${got} vs ${want}`);
	got.forEach((v, i) =>
		assert.ok(Math.abs(v - want[i]) < 1e-6, `${got} vs ${want}`));
}

/* the box of band b's dash: [x, y, w, h], one px high on this plot */
function dash_box(b: number, x0: number, w: number): number[]
{
	const mid = BOTTOM - (b + 0.5) * ROW;

	return [x0, mid - 0.5, w, 1];
}

test(
	"B6 With the map on, the canvas is cut: the square at the top of a high "
	+ "canvas, at the left of a wide one, centred across; the map in the "
	+ "rest. With the map off, the whole square as before",
	() =>
{
	/* 1. high, 240 x 300: a square of 200 (300 / 1.5) centred across, its
		fade, its arcs and its L label in it; the map's fade under it */
	const high = map_rig(240, 300, front_feed());

	high.ui.draw(0, 0.1);
	assert.ok(high.trail.includes("fillRect(20, 0, 200, 200)"));
	assert.ok(high.trail.includes("fillRect(0, 200, 240, 100)"));
	assert.ok(high.trail.some((l) => l.startsWith("arc(120, 100, 42, ")));
	high.ui.resize();
	assert.ok(high.bg.includes("fillText(L, 23, 100)"), high.bg.join("\n"));
	assert.ok(high.bg.includes("fillText(R, 217, 100)"));

	/* 2. wide, 300 x 240: the square at the left, centred down; the map
		beside it */
	const wide = map_rig(300, 240, front_feed());

	wide.ui.draw(0, 0.1);
	assert.ok(wide.trail.includes("fillRect(0, 20, 200, 200)"));
	assert.ok(wide.trail.includes("fillRect(200, 0, 100, 240)"));
	assert.ok(wide.trail.some((l) => l.startsWith("arc(100, 120, 42, ")));

	/* 3. off: one fade over the whole square and nothing past it */
	const off = map_rig(200, 200, front_feed(), false);

	off.ui.draw(0, 0.1);
	assert.equal(off.trail.filter((l) => l.includes("destination-out")).length,
		1);
	assert.deepEqual(off.trail.filter((l) => l.startsWith("fillRect(")),
		["fillRect(0, 0, 200, 200)"]);
	assert.ok(off.trail.some((l) => l.startsWith("arc(100, 100, 42, ")));
});

test(
	"B7 The map's part fades slower than the square: destination-out at "
	+ "ease(dt, 0.5), after the square's own fade",
	() =>
{
	const { ui, trail } = map_rig(200, 300, front_feed());

	ui.draw(0, 0.1);
	const at = trail.lastIndexOf("globalCompositeOperation = destination-out");

	assert.ok(at > 0, "a second fade");
	assert.deepEqual(trail.slice(at, at + 4), [
		"globalCompositeOperation = destination-out",
		`fillStyle = rgba(0,0,0,${1 - Math.exp(-0.1 / 0.5)})`,
		"fillRect(0, 200, 200, 100)",
		"globalCompositeOperation = source-over",
	]);
});

test(
	"B8 Each band is a dash across at its balance, at its own row (band 0 at "
	+ "the bottom), as wide as it is out of phase, fainter when wide, in its "
	+ "colour; a quiet band is not drawn",
	() =>
{
	/* 1. in phase in the middle; in phase hard left; no phase at +0.5;
		two quiet bands (under 4 % of the scale, and silent) */
	const feed = bands_feed([
		{ b: 0, x: 0, y: 1, lev: -36 },
		{ b: 36, x: -1, y: 1, lev: -36 },
		{ b: 71, x: 0.5, y: 0, lev: -36 },
		{ b: 20, x: 0, y: 1, lev: -64 },
	]);
	const { ui, trail } = map_rig(200, 300, feed);
	const short = 0.015 * WIDE;

	ui.draw(0, 0.1);
	const dashes = map_dashes(trail);

	/* 2. the three heard bands, in band order, nothing for band 20 */
	assert.deepEqual(dashes.map((d) => d.style), ["band0", "band36", "band71"]);
	/* a point of sound: a short dash around the middle (100) */
	near(dashes[0].rects[0], dash_box(0, 100 - short, 2 * short));
	/* hard left: the dash starts at the plot's left edge, kept inside */
	near(dashes[1].rects[0], dash_box(36, LEFT, short));
	/* no phase: half the plot wide, around three quarters across (147) */
	near(dashes[2].rects[0], dash_box(71, 147 - WIDE / 4, WIDE / 2));
	/* 3. half the level scale; a dash half the plot wide is fainter */
	near([dashes[0].alpha, dashes[2].alpha],
		[0.5 * (1 - 0.6 * 0.03), 0.5 * (1 - 0.6 * 0.5)]);
});

test(
	"B9 A band out of phase is drawn dotted: dots of 3 css px, gaps of 3",
	() =>
{
	/* 1. out of phase: the whole plot wide, at a fifth of the level */
	const feed = bands_feed([{ b: 50, x: 0, y: -1, lev: -36 }]);
	const { ui, trail } = map_rig(200, 300, feed);

	ui.draw(0, 0.1);
	const [dash] = map_dashes(trail);
	const mid = BOTTOM - 50.5 * ROW;

	/* 2. 32 dots from 6 to 194, the last one cut at the edge */
	assert.equal(dash.style, "band50");
	assert.ok(Math.abs(dash.alpha - 0.2) < 1e-6);
	assert.equal(dash.rects.length, 32);
	near(dash.rects[0], [LEFT, mid - 0.5, 3, 1]);
	near(dash.rects[1], [LEFT + 6, mid - 0.5, 3, 1]);
	near(dash.rects[31], [LEFT + 186, mid - 0.5, 2, 1]);
});

test(
	"B10 The map's background: its edges, a middle line, a rule and a name "
	+ "at 100, 1k and 10k Hz, and L, left · right by pitch, R over the plot",
	() =>
{
	const { ui, bg } = map_rig(200, 300, front_feed());

	ui.resize();
	/* 1. the edges and the middle, the plot's height (212 to 296) */
	for (const x of [LEFT, LEFT + WIDE - 1, 100])
		assert.ok(bg.includes(`fillRect(${x}, 212, 1, 84)`), String(x));
	/* 2. each tick: a rule across the plot and its name at the left */
	const ticks: [number, string][] = [[100, "100"], [1000, "1k"],
		[10000, "10k"]];

	for (const [hz, name] of ticks)
	{
		const t = Math.log(hz / 20) / Math.log(1000);
		const y = Math.round(BOTTOM - t * 84);

		assert.ok(bg.includes(`fillRect(${LEFT}, ${y}, ${WIDE}, 1)`), name);
		assert.ok(bg.includes(`fillText(${name}, 9, ${y - 1})`), name);
	}
	/* 3. the row over the plot; the square keeps its own L and R */
	assert.ok(bg.includes("fillText(L, 6, 206)"));
	assert.ok(bg.includes("fillText(left · right by pitch, 100, 206)"));
	assert.ok(bg.includes("fillText(R, 194, 206)"));
	assert.ok(bg.includes("fillText(L, 3, 100)"));
});

test(
	"B11 readout on the map names the band of the row under the pointer, as "
	+ "for an arc, when it is heard; else the map's explanation",
	() =>
{
	/* 1. band 3 in front (on the square), band 36 hard left (on the map) */
	const feed = bands_feed([
		{ b: 3, x: 0, y: 1, lev: -36 },
		{ b: 36, x: -1, y: 1, lev: -30 },
	]);
	const { ui } = map_rig(200, 300, feed);
	const explain = "left–right map · across = where a band sits between "
		+ "the speakers · up = its pitch · a wide dash = spread wide · "
		+ "dotted = out of phase";

	/* 2. band 36's row, anywhere across: its line, as an arc's */
	assert.equal(ui.readout(150, BOTTOM - 36.5 * ROW),
		"664Hz · 45° L · phase +1.00 · -30.0 dB");
	/* 3. a silent row, the map's margin: the explanation */
	assert.equal(ui.readout(100, BOTTOM - 10.5 * ROW), explain);
	assert.equal(ui.readout(2, 250), explain);
	/* 4. the square still names its arcs */
	assert.equal(
		ui.readout(100, 58), "28Hz · centre · phase +1.00 · -36.0 dB");
});

test(
	"B12 resize with the map on sizes both canvases to the box's css width "
	+ "and height; off, square to its css height",
	() =>
{
	/* 1. a box of 240 x 300 css px whose canvases are still 1 x 1 */
	const on = map_rig(240, 300, front_feed());
	const off = map_rig(240, 300, front_feed(), false);

	for (const r of [on, off])
	{
		for (const cv of [r.canvas, r.bg_canvas])
		{
			cv.width = 1;
			cv.height = 1;
		}
		r.ui.resize();
	}
	/* 2. the map on: the box; off: the square of the height, as before */
	for (const cv of [on.canvas, on.bg_canvas])
		assert.deepEqual([cv.width, cv.height], [240, 300]);
	for (const cv of [off.canvas, off.bg_canvas])
		assert.deepEqual([cv.width, cv.height], [300, 300]);
});
