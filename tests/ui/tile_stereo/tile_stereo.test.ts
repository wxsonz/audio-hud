// Tests of ui/tile_stereo, one per behaviour of its CONTRACT.md (PROOF-2).
// The expected strings and pixel positions are worked out from the old code in
// hud.ts (drawStereo, faceStereo, readout) and checked by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/tile_stereo/index.ts";
import { RADAR_BANDS } from "../../../shared/index.ts";
import type { t_radar, t_stats } from "../../../shared/index.ts";
import type { t_feed_view } from "../../../shared/ui_context.ts";
import {
	fake_feed, fake_surface, fake_theme, fake_tile_deps,
} from "../../support/ui_fakes.ts";
import { golden_read } from "../../golden/golden.ts";

/* the final stats of a golden engine run: heard, nearly mono */
function golden_stats(): t_stats
{
	const run = golden_read("engine_drums_128_bpm") as
		{ final: { stats: t_stats } };

	return run.final.stats;
}

/* a heard stats object with the given fields changed */
function heard(over: Partial<t_stats>): t_stats
{
	return { ...golden_stats(), heard: true, ...over };
}

/* a tile on fakes; the feed views given in `feed` replace the defaults */
function tile_with(feed: Partial<t_feed_view>)
{
	const deps = fake_tile_deps("stereo", {
		feed: { ...fake_feed(), ...feed },
	});
	const [tile] = folder.tile_stereo_create(() => deps);

	return { tile, deps };
}

test("B1 each of 72 bands draws a side column; accent = mix side", () =>
{
	/* 1. every band at y 0 (side 0.5) and lev -36 (level 0.5, alpha 0.625) */
	const radar: t_radar = {
		x: new Float32Array(RADAR_BANDS),
		y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS).fill(-36),
	};
	const { tile, deps } = tile_with({
		stats: () => heard({ side: 0.2 }),
		radar_display: () => radar,
	});

	/* 2. draw: 72 columns, the first one at y 16.67 on a 100 high canvas */
	tile.draw(0, 0.016);
	const column = "fillStyle = rgba(0,0,0,0.625)";
	assert.equal(deps.log.filter((l) => l === column).length, RADAR_BANDS);
	const first = deps.log.indexOf(column);
	assert.match(deps.log[first + 1], /^fillRect\(0, 16\.66/);

	/* 3. the accent line: side 0.2 is y 60.67 on this canvas, drawn at 61 */
	assert.ok(deps.log.includes("fillRect(0, 61, 200, 1)"));
});

test("B2 the 20-120 Hz zone is shaded; ticks and scale words are drawn", () =>
{
	/* 1. a surface that records the ticks handed to it */
	const ticks: number[][] = [];
	const surface = {
		...fake_surface(),
		freq_ticks: (_ctx: CanvasRenderingContext2D, w: number, h: number) =>
		{
			ticks.push([w, h]);
		},
	};
	const deps = fake_tile_deps("stereo", { surface });
	const [tile] = folder.tile_stereo_create(() => deps);

	/* 2. draw the empty frame (feed stats null) */
	tile.draw(0, 0.016);

	/* 3. the zone is 0..x(120) wide above the 10 px bottom margin */
	const zone = `fillRect(0, 0, ${fake_surface().freq_x(120, 200)}, 90)`;
	assert.ok(deps.log.includes(zone));
	assert.deepEqual(ticks, [[200, 100]]);

	/* 4. the scale lines at 0.15 (y 68), 0.3 (y 46) and 0.5, then "mono" */
	assert.ok(deps.log.includes("fillRect(0, 68, 200, 1)"));
	assert.ok(deps.log.includes("fillText(narrow, 198, 63)"));
	assert.ok(deps.log.includes("fillText(wide, 198, 41)"));
	assert.ok(deps.log.some((l) => l.startsWith("fillText(very wide, 198, ")));
	assert.ok(deps.log.includes("fillText(mono, 2, 7)"));
});

test("B2 the scale words sit over the bars and the accent line, each on "
	+ "a plate its size", () =>
{
	/* 1. every band heard, so columns reach every scale line */
	const radar: t_radar = {
		x: new Float32Array(RADAR_BANDS),
		y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS).fill(-36),
	};
	const { tile, deps } = tile_with({
		stats: () => heard({ side: 0.2 }),
		radar_display: () => radar,
	});

	tile.draw(0, 0.016);
	const column = "fillStyle = rgba(0,0,0,0.625)";
	const last_column = deps.log.lastIndexOf(column);
	const narrow = deps.log.indexOf("fillText(narrow, 198, 63)");
	const mono = deps.log.indexOf("fillText(mono, 2, 7)");

	/* 2. the words come after the last column and the accent line */
	assert.ok(narrow > last_column);
	assert.ok(mono > last_column);
	assert.ok(narrow > deps.log.indexOf("fillRect(0, 61, 200, 1)"));
	/* 3. each on a plate of the background: the word's 36 px and 2 around */
	assert.deepEqual(deps.log.slice(narrow - 3, narrow), [
		"fillStyle = rgba(#000000,0.8)",
		"fillRect(160, 58, 40, 10)",
		"fillStyle = #888888",
	]);
	assert.equal(deps.log[mono - 2], "fillRect(0, 2, 28, 10)");
});

test("B3 view: width word, side/corr/<120 numbers, level 1 or 2 by loss", () =>
{
	/* 1. the word and the numbers of a heard stats object */
	const { tile } = tile_with({});
	const view = tile.view(heard({ side: 0.1, corr: 0.93, lowSide: 0.02 }));

	assert.deepEqual(view, {
		em: ["narrow"],
		nums: ["<i>side</i> 10%", "<i>corr</i> +0.93", "<i>&lt;120</i> 2%"],
		level: 0,
	});

	/* 2. the level steps: 1 above 1.5 dB of mono loss, 2 above 3 dB or side */
	assert.equal(tile.view(heard({ side: 0.1, monoLoss: 2 })).level, 1);
	assert.equal(tile.view(heard({ side: 0.1, monoLoss: 4 })).level, 2);
	assert.equal(tile.view(heard({ side: 0.6, monoLoss: 0 })).level, 2);

	/* 3. nothing heard: no word and level 0 */
	assert.deepEqual(tile.view(heard({ heard: false, side: 0.6 })).em, []);
	assert.equal(tile.view(heard({ heard: false, monoLoss: 4 })).level, 0);
});

test("B4 stats null: the empty frame is drawn and no band is", () =>
{
	/* 1. stats null: the frame is drawn, the bands are not */
	let dir_calls = 0;
	const deps = fake_tile_deps("stereo", {
		theme: {
			...fake_theme(),
			dir_rgb: () =>
			{
				dir_calls++;
				return new Float64Array(3);
			},
		},
	});
	const [tile] = folder.tile_stereo_create(() => deps);

	/* 2. the empty frame is there; no band colour and no accent line */
	tile.draw(0, 0.016);
	assert.ok(deps.log.includes("fillText(mono, 2, 7)"));
	assert.ok(deps.log.some((l) => l.startsWith("fillText(narrow, ")));
	const painted = deps.log.some((l) => l.startsWith("fillStyle = rgba(0"));
	assert.equal(painted, false);
	assert.equal(dir_calls, 0);
});

test("B5 cells(s) equal the old faceStereo, order and priority", () =>
{
	/* 1. the old faceStereo on the golden final stats, worked out by hand */
	const { tile } = tile_with({});
	const cells = tile.cells(golden_stats());

	assert.deepEqual(cells, [
		{ h: "<i>side</i> 0%", p: 0 },
		{ h: "<i>corr</i> +1.00", p: 1 },
		{ h: "<i>mono loss</i> 0.0<i> dB</i>", p: 1 },
		{ h: "<b>mono bass ✓</b>", p: 1 },
		{ h: "<i>L/R</i> +0.0<i> dB</i>", p: 2 },
		{ h: "<i>sub</i> 0%", p: 3 },
		{ h: "<i>low</i> 0%", p: 3 },
		{ h: "<i>mid</i> 0%", p: 3 },
		{ h: "<i>high</i> 0%", p: 3 },
	]);
});

test("B6 readout(x, y) returns the old stereo branch text", () =>
{
	/* 1. band 10 at x 30 of 200: centre 55 Hz, side (1 - 0.5) / 2 = 25 % */
	const radar: t_radar = {
		x: new Float32Array(RADAR_BANDS),
		y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS),
	};
	radar.y[10] = 0.5;
	const { tile } = tile_with({
		stats: () => heard({ side: 0.2, monoLoss: 2.5 }),
		radar: () => radar,
	});
	const tail = " · whole mix 20% (line) · mono loss 2.5 dB · " +
		"shaded = below 120 Hz, keep mono · colour = pan (blue L, magenta R)";

	/* 2. x 0 gives centre; x 0.5 each gives 45 degrees to the right */
	assert.equal(tile.readout(30, 0), "55Hz: side 25% · centre" + tail);
	radar.x[10] = 0.5;
	radar.y[10] = 0.5;
	assert.equal(tile.readout(30, 0), "55Hz: side 25% · 45° R" + tail);
});
