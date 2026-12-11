// Tests of ui/tile_track, one per behaviour of its CONTRACT.md (PROOF-2).
// The stats come from the engine golden (engine_drums_128_bpm); the canvas is
// the 200 x 100 fake, device ratio 1, so the hexagon is centred at (100, 50)
// with radius 39 / 1.16: the names at 1.16 of it end 11 px from the middle
// of the top one, inside the canvas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tile_track_create } from "../../../ui/tile_track/index.ts";
import type {
	t_stats, t_now, t_tile, t_track_summary,
} from "../../../shared/index.ts";
import type { t_library_view } from "../../../shared/ui_context.ts";
import {
	fake_feed, fake_player, fake_tile_deps,
} from "../../support/ui_fakes.ts";
import { golden_read } from "../../golden/golden.ts";

const CX = 100;
const CY = 50;
const RADIUS = 39 / 1.16;

/* the golden's JSON keeps NaN and Infinity as strings: put them back */
function revive(v: unknown): unknown
{
	if (v === "NaN")
		return NaN;
	if (v === "Infinity")
		return Infinity;
	if (v === "-Infinity")
		return -Infinity;
	if (Array.isArray(v))
		return v.map(revive);
	if (v && typeof v === "object")
		return Object.fromEntries(
			Object.entries(v).map(([k, x]) => [k, revive(x)]));
	return v;
}

/* the stats of a 128 bpm drum loop, heard, from the engine golden */
function golden_stats(): t_stats
{
	const doc = golden_read("engine_drums_128_bpm") as
		{ final: { stats: unknown } };

	return revive(doc.final.stats) as t_stats;
}

/* the library means the tile reads for its DENSE, WIDE, BRIGHT and LOW axes */
const MEANS: Record<string, number> = {
	onsetRate: 6.2, side: 0.25, centroid: 4000, low: -2.5,
};

/* a library of n tracks; pct is what percentile() answers (NaN under 5) */
function lib_fake(
	n: number, pct: number, plays = 0,
	last: t_track_summary | null = null): t_library_view
{
	return {
		library: () => ({ n, fields: {} }),
		track_info: () => ({ plays, last }),
		mean: (key) => MEANS[key] ?? NaN,
		percentile: () => pct,
		balance_medians: () => null,
	};
}

/* the same, as the page has it: one tap's plays */
function lib_on_tap(n: number, pct: number, tap: string): t_library_view
{
	return { ...lib_fake(n, pct), library: () => ({ n, fields: {}, tap }) };
}

/* the track tile on fakes, with its drawing log and the player's now */
function tile_on(
	stats: t_stats | null, library: t_library_view, now: t_now = {}): {
	tile: t_tile; log: string[];
}
{
	const deps = fake_tile_deps("track", {
		feed: { ...fake_feed(), stats: () => stats },
		library,
		player: { ...fake_player(), now: () => now },
	});
	const [tile] = tile_track_create(() => deps);

	return { tile, log: deps.log };
}

/* the [x, y] of each moveTo and lineTo in a slice of the log */
function points_of(calls: string[]): [number, number][]
{
	return calls
		.filter((c) => /^(moveTo|lineTo)\(/.test(c))
		.map((c): [number, number] =>
		{
			const [x, y] = c.slice(c.indexOf("(") + 1, -1).split(", ");

			return [Number(x), Number(y)];
		});
}

/* the points of the value polygon: from the beginPath before closePath */
function polygon_points(log: string[]): [number, number][]
{
	const close = log.indexOf("closePath()");
	const start = log.lastIndexOf("beginPath()", close);

	return points_of(log.slice(start, close));
}

/* a point at an angle (0 = right, pi/2 = down) and a distance from centre */
function at(angle: number, dist: number): [number, number]
{
	return [CX + Math.cos(angle) * dist, CY + Math.sin(angle) * dist];
}

/* the angle of corner i: corner 0 is straight up */
function corner_angle(i: number): number
{
	return -Math.PI / 2 + (i * Math.PI) / 3;
}

function near(actual: number, expect: number): void
{
	assert.ok(Math.abs(actual - expect) < 1e-6, `${actual} is not ${expect}`);
}

test(
	"B1 Six axes LOUD, PUNCH, DENSE, WIDE, BRIGHT, LOW; each "
	+ "value's radius is its library percentile, or its fixed range "
	+ "(centroid on a log scale) with fewer than 5 logged tracks; "
	+ "vertex labels carry the percentile",
	() =>
{
	/* 1. with a log of 12 tracks every axis reaches its percentile, 0.5 */
	const ranked = tile_on(golden_stats(), lib_fake(12, 0.5));

	ranked.tile.draw(0, 0);
	const pts = polygon_points(ranked.log);

	assert.equal(pts.length, 6);
	pts.forEach(([x, y], i) =>
	{
		const a = corner_angle(i);

		near(x, CX + Math.cos(a) * RADIUS * 0.5);
		near(y, CY + Math.sin(a) * RADIUS * 0.5);
	});
	/* the vertex labels carry each percentile, under its name */
	const labels = ranked.log.filter((c) => c.startsWith("fillText(50%, "));

	assert.equal(labels.length, 6);
	/* 2. under 5 tracks the fixed ranges apply; centroid is on a log scale */
	const s = golden_stats();
	const fixed = tile_on(s, lib_fake(3, NaN));

	fixed.tile.draw(0, 0);
	const fx = [
		(s.I + 30) / 25,
		(s.PLR - 4) / 16,
		6.2 / 10,
		0.25 / 0.5,
		Math.log(4000 / 500) / Math.log(5000 / 500),
		(-2.5 + 6) / 12,
	];
	const got = polygon_points(fixed.log);

	assert.equal(got.length, 6);
	got.forEach(([x, y], i) =>
	{
		const a = corner_angle(i);

		near(x, CX + Math.cos(a) * RADIUS * fx[i]);
		near(y, CY + Math.sin(a) * RADIUS * fx[i]);
	});
	/* 3. the fixed case prints no percentages on the vertices */
	assert.equal(fixed.log.some((c) => /^fillText\(\d+%, /.test(c)), false);
});

test(
	"B2 view: play n or first play, and library n tracks, then the "
	+ "fixed-range note under 5 as a part of its own",
	() =>
{
	const s = golden_stats();
	/* 1. a track heard for the first time */
	const first = tile_on(s, lib_fake(12, 0.5), { trackid: "abc" }).tile;

	assert.deepEqual(first.view(s), {
		em: ["first play"], nums: ["<i>library</i> 12 <i>tracks</i>", ""],
		level: 0,
	});
	/* 2. a track with three plays before this one */
	const again = tile_on(s, lib_fake(12, 0.5, 3), { trackid: "abc" }).tile;

	assert.deepEqual(again.view(s).em, ["play 4"]);
	/* 3. nothing playing: no header word */
	const none = tile_on(s, lib_fake(12, 0.5)).tile;

	assert.deepEqual(none.view(s).em, [""]);
	/* 4. under 5 tracks a second part says the radar uses fixed ranges */
	const small = tile_on(s, lib_fake(3, NaN), { trackid: "abc" }).tile;

	assert.deepEqual(small.view(s).nums, ["<i>library</i> 3 <i>tracks</i>",
		"<i>radar uses fixed ranges until 5</i>"]);
	/* 5. one tap's plays: it is named, and a tap with none says so */
	const on = tile_on(s, lib_on_tap(12, 0.5, "heard")).tile;
	const empty = tile_on(s, lib_on_tap(0, NaN, "<x>")).tile;

	assert.deepEqual(on.view(s).nums,
		["<i>library</i> 12 <i>tracks on heard</i>", ""]);
	assert.deepEqual(empty.view(s).nums, ["<i>no plays on &#60;x&#62; yet</i>",
		"<i>radar uses fixed ranges until 5</i>"]);
});

test(
	"B3 readout names the axis nearest the pointer's angle, its "
	+ "value with unit, and higher than n% of N logged tracks or "
	+ "the fixed range",
	() =>
{
	const { tile } = tile_on(golden_stats(), lib_fake(12, 0.5));
	/* 1. 0.4 rad clockwise of the top is LOUD */
	const [x1, y1] = at(corner_angle(0) + 0.4, 30);

	assert.ok(tile.readout(x1, y1).startsWith("LOUD: -19.0 LUFS"));
	/* 2. just left of straight down is WIDE, the 4th corner */
	const [x2, y2] = at(Math.PI / 2 - 0.2, 30);

	assert.ok(tile.readout(x2, y2).startsWith("WIDE: 25% side"));
	/* 3. just past the 6th corner, going round to the top left: LOW */
	const [x3, y3] = at(corner_angle(5) - 0.1, 30);

	assert.ok(tile.readout(x3, y3).startsWith("LOW: -2.5 dB vs pink"));
	/* 4. under 5 tracks the readout names the fixed range instead */
	const small = tile_on(golden_stats(), lib_fake(3, NaN)).tile;

	assert.ok(small.readout(x1, y1).includes("(fixed range -30…-5; "));
	/* 5. one tap's plays: the rank names the tap */
	const on = tile_on(golden_stats(), lib_on_tap(12, 0.5, "heard"));

	assert.ok(on.tile.readout(x1, y1)
		.endsWith("higher than 50% of 12 logged tracks on heard"));
});

test(
	"B4 When stats() is null, then draw shows the empty frame "
	+ "(grid, axes, ticks) and view / cells are not called",
	() =>
{
	/* 1. no stats: the two rings and the six names, no value shape */
	const lib = lib_fake(12, 0.5);
	let reads = 0;
	const counted: t_library_view = {
		...lib,
		library: () =>
		{
			reads++;
			return lib.library();
		},
	};
	const { tile, log } = tile_on(null, counted);

	tile.draw(0, 0);
	assert.equal(log.includes("closePath()"), false);
	assert.equal(log.filter((c) => c === "stroke()").length, 2);
	for (const name of ["LOUD", "PUNCH", "DENSE", "WIDE", "BRIGHT", "LOW"])
		assert.ok(log.some((c) => c.startsWith(`fillText(${name}, `)), name);
	/* 2. draw itself reads no view: the header and the cells are the page's */
	assert.equal(reads, 0);
});

test(
	"B5 cells(s) returns the same cells, in the same order and "
	+ "priorities, as the old face* function",
	() =>
{
	/* 1. the golden stats, a library of 7 and a last play */
	const last: t_track_summary = {
		trackid: "x", I: -10.2, bpm: 128, camelot: "4B",
	};
	const { tile } = tile_on(golden_stats(), lib_fake(7, NaN, 0, last));

	assert.deepEqual(tile.cells(golden_stats()), [
		{ h: "<i>LOUD</i> -19.0<i> LUFS</i>", p: 2 },
		{ h: "<i>PUNCH</i> 18.7<i> dB</i>", p: 2 },
		{ h: "<i>DENSE</i> 6.2<i> /s</i>", p: 2 },
		{ h: "<i>WIDE</i> 25%", p: 2 },
		{ h: "<i>BRIGHT</i> 4000<i> Hz</i>", p: 2 },
		{ h: "<i>LOW</i> -2.5<i> dB</i>", p: 2 },
		{ h: "<i>last</i> -10.2 · 128 · 4B", p: 2 },
		{ h: "<i>lib</i> 7<i> tracks</i>", p: 3 },
	]);
	/* 2. no last play gives a dash, and a library under 5 says "of 5" */
	const bare = tile_on(golden_stats(), lib_fake(3, NaN)).tile;
	const cells = bare.cells(golden_stats());

	assert.deepEqual(cells[6], { h: "<i>last</i> –", p: 2 });
	assert.deepEqual(cells[7], { h: "<i>lib</i> 3<i> of 5</i>", p: 3 });
});

test(
	"B6 readout returns the same text as the old branch of "
	+ "readout() for the same state",
	() =>
{
	/* 1. under 5 tracks: PUNCH at 30 px, the fixed range branch */
	const small = tile_on(golden_stats(), lib_fake(3, NaN)).tile;
	const [x1, y1] = at(corner_angle(1), 30);

	assert.equal(small.readout(x1, y1),
		"PUNCH: 18.7 PLR dB (fixed range 4…20; "
		+ "percentiles after 5 logged tracks)");
	/* 2. with 12 tracks: LOUD at the top, the percentile branch */
	const ranked = tile_on(golden_stats(), lib_fake(12, 0.5)).tile;
	const [x2, y2] = at(corner_angle(0), 30);

	assert.equal(ranked.readout(x2, y2),
		"LOUD: -19.0 LUFS → higher than 50% of 12 logged tracks");
	/* 3. centroid reads as whole Hz in its fixed range */
	const [x3, y3] = at(corner_angle(4), 30);

	assert.equal(small.readout(x3, y3),
		"BRIGHT: 4000 Hz (fixed range 500…5000; "
		+ "percentiles after 5 logged tracks)");
});
