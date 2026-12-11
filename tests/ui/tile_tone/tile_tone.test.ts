// Tests of ui/tile_tone, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/tile_tone/index.ts";
import { ROWS, type t_stats, type t_tile } from "../../../shared/index.ts";
import type { t_tile_deps } from "../../../shared/ui_context.ts";
import {
	fake_canvas, fake_feed, fake_library, fake_surface, fake_tile_deps,
	type t_call, type t_fake_deps,
} from "../../support/ui_fakes.ts";
import { golden_read } from "../../golden/golden.ts";

type t_made = { tiles: t_tile[]; deps: Record<string, t_fake_deps> };

/* both tiles on fakes; `over` replaces parts of each tile's deps */
function make(over: Partial<t_tile_deps> = {}): t_made
{
	const deps: Record<string, t_fake_deps> = {};
	const tiles = folder.tile_tone_create((id) =>
	{
		const d = fake_tile_deps(id, over);

		deps[id] = d;
		return d;
	});

	return { tiles, deps };
}

function tile(made: t_made, id: string): t_tile
{
	const found = made.tiles.find((t) => t.id === id);

	assert.ok(found, `no tile ${id}`);
	return found;
}

/* the pink-noise golden run's stats: a real engine snapshot */
function golden_stats(): t_stats
{
	const g = golden_read("engine_pink_noise") as { final: { stats: t_stats } };

	return g.final.stats;
}

function stats_with(patch: Partial<t_stats>): t_stats
{
	return { ...golden_stats(), ...patch };
}

/* the library medians of a balance band: 1.4 dB, the rest 0 */
const MEDIANS_14 = [1.4, 0, 0, 0, 0, 0, 0, 0];

function flat(v: number): Float32Array
{
	return new Float32Array(ROWS).fill(v);
}

/* the last fillStyle set before log entry i, "" when none */
function fill_before(log: t_call[], i: number): string
{
	for (let k = i - 1; k >= 0; k--)
	{
		if (log[k].startsWith("fillStyle = "))
			return log[k];
	}
	return "";
}

/* the index of the bar of band b on a 200 px wide, 8-band picture */
function bar_index(log: t_call[], b: number): number
{
	const x = String(b * 25 + 25 * 0.22);

	return log.findIndex((e) => e.startsWith(`fillRect(${x}, `));
}

test("B1 Tone plots the long-term spectrum minus its 100 Hz-10 kHz mean "
	+ "on a +-24 dB axis, with the tilt line, and centroid, 95 % and "
	+ "bandwidth markers on three label rows; the tilt label on a plate of "
	+ "the background; wall bandwidth is warn.", () =>
{
	const s = stats_with({
		heard: true, steep: true, cutoff: 9000,
		centroid: 3000, rolloff: 12000, slope: -3,
	});
	const made = make({
		carries_values: () => true,
		feed: {
			...fake_feed(),
			stats: () => s,
			long_term_db: () => flat(-60),
			long_term_display: () => flat(-60),
			tone_display: () => ({
					slope: -3, centroid: 3000, rolloff: 12000, cutoff: 9000,
				side: 0,
			}),
		},
	});
	const log = made.deps.tone.log;

	tile(made, "tone").draw(0, 0);
	/* the spectrum is one stroked line, and the tilt a dashed one */
	assert.ok(log.includes("stroke()"));
	assert.ok(log.includes("setLineDash(4,3)"));
	/* the tilt label sits on a plate of the background, its measured width
		(16 letters of 6 px) plus 2 px, one row high: the line does not cross
		it */
	const tilt = log.findIndex((e) =>
		e.startsWith("fillText(tilt -3.0 dB/oct, "));

	assert.deepEqual(log.slice(tilt - 3, tilt + 1), [
		"fillStyle = rgba(#000000,0.8)", "fillRect(1, 79, 98, 9)",
		"fillStyle = #888888", "fillText(tilt -3.0 dB/oct, 2, 79)",
	]);
	/* three markers on their rows: centroid 0, 95 % 9, bandwidth 18 */
	assert.ok(log.some((e) =>
		e.startsWith("fillText(centroid 3.00k, ") && e.endsWith(", 0)")));
	assert.ok(log.some((e) =>
		e.startsWith("fillText(95% 12.0k, ") && e.endsWith(", 9)")));
	/* a steep bandwidth is a wall, drawn in the warn colour */
	const wall = log.findIndex((e) => e.startsWith("fillText(wall 9.00k, "));

	assert.ok(wall >= 0);
	assert.ok(log[wall].endsWith(", 18)"));
	assert.equal(fill_before(log, wall), "fillStyle = #ffff00");
});

/* the labels drawn: text, left, right and row, from the fake's 6 px a char */
function labels_of(log: t_call[]): { txt: string; l: number; r: number;
	y: number }[]
{
	/* 1. each fillText, with the last textAlign set before it */
	const found = [];

	for (let i = 0; i < log.length; i++)
	{
		const m = /^fillText\((.*), ([-\d.]+), ([-\d.]+)\)$/.exec(log[i]);

		if (!m)
			continue;
		const x = Number(m[2]);
		const w = m[1].length * 6;
		const right = log.slice(0, i).findLast((e) =>
			e.startsWith("textAlign = ")) === "textAlign = right";

		/* 2. its span: left of x when right-aligned, else right of it */
		found.push({ txt: m[1], l: right ? x - w : x, r: right ? x : x + w,
			y: Number(m[3]) });
	}
	return found;
}

/* the tone tile drawn with its three markers at these frequencies */
function marker_draw(freq: number[], labelled: boolean): t_call[]
{
	/* 1. the stats and the shape at those frequencies, a steep cutoff */
	const [centroid, rolloff, cutoff] = freq;
	const s = stats_with({
		heard: true, steep: true, centroid, rolloff, cutoff,
	});
	const made = make({
		carries_values: () => labelled,
		feed: {
			...fake_feed(),
			stats: () => s,
			long_term_db: () => flat(-60),
			long_term_display: () => flat(-60),
			tone_display: () => ({
				slope: -3, centroid, rolloff, cutoff, side: 0,
			}),
		},
	});

	/* 2. one draw, and what it logged */
	tile(made, "tone").draw(0, 0);
	return made.deps.tone.log;
}

/* the marker labels of a drawn log, without the tilt label */
function marker_labels_of(log: t_call[])
{
	return labels_of(log).filter((l) => !l.txt.startsWith("tilt "));
}

test("B1 marker labels: one row each, so they never meet, each inside the "
	+ "canvas beside its line (left of it near the right edge), drawn over "
	+ "every rule on a plate of the background.", () =>
{
	/* 1. close markers, plain and labelled, in the middle and at the edge */
	for (const freq of [[3000, 3200, 3500], [3557, 15000, 17000],
		[16000, 16500, 17000]])
	{
		for (const labelled of [false, true])
		{
			const labels = marker_labels_of(marker_draw(freq, labelled));

			assert.equal(labels.length, 3);
			/* 2. three rows, and every label within 0-200 */
			assert.deepEqual(labels.map((l) => l.y), [0, 9, 18]);
			for (const l of labels)
				assert.ok(l.l >= 0 && l.r <= 200, `${l.txt} ${l.l}-${l.r}`);
		}
	}
	/* 3. the centroid at x 150: its 84 px label goes left of the line */
	const log = marker_draw([3557, 15000, 17000], true);
	const [centroid] = marker_labels_of(log);

	assert.equal(centroid.txt, "centroid 3.56k");
	assert.ok(Math.abs(centroid.r - 148) < 0.1, String(centroid.r));
	/* 4. every label after the last rule, on a plate of the background */
	const last_rule = log.findLastIndex((e) => e.endsWith(", 11, 1, 79)"));
	const texts = log.flatMap((e, i) =>
		e.startsWith("fillText(") && !e.startsWith("fillText(tilt") ? [i] : []);

	for (const i of texts)
	{
		assert.ok(i > last_rule);
		assert.equal(log[i - 3], "fillStyle = rgba(#000000,0.8)");
		assert.match(log[i - 2], /^fillRect\(/);
	}
});

test("B2 Balance draws 8 bars of bal clamped to +-12 dB, colour bad above 9, "
	+ "warn above 6, else subtle; the library median is a tick on each bar; "
	+ "names shorten to su ba mu bx hk pr si ai on narrow tiles.", () =>
{
	const s = stats_with({ heard: true, bal: [10, 7, 0, 0, 0, 0, 0, 0] });
	const made = make({
		feed: {
			...fake_feed(),
			stats: () => s,
			balance_display: () => new Float64Array([30, 7, 0, 0, 0, 0, 0, 0]),
		},
		library: {
			...fake_library(),
			balance_medians: () => [1.5, 0, 0, 0, 0, 0, 0, 0],
		},
	});
	const log = made.deps.bal.log;

	tile(made, "bal").draw(0, 0);
	/* colours: bad for 10 dB, warn for 7 dB, subtle for 0 dB */
	assert.equal(fill_before(log, bar_index(log, 0)), "fillStyle = #ff0000");
	assert.equal(fill_before(log, bar_index(log, 1)), "fillStyle = #ffff00");
	assert.equal(fill_before(log, bar_index(log, 2)),
		"fillStyle = rgba(#aaaaaa,0.75)");
	/* the clamp: 30 dB is drawn as 12 dB, the full half height of 42 px */
	assert.ok(log[bar_index(log, 0)].endsWith(", 42)"));
	/* the library median of band 0: a white tick at 1.5 dB */
	const tick = log.findIndex((e) => e.startsWith("fillRect(3.5, 38.75, "));

	assert.ok(tick >= 0);
	assert.equal(fill_before(log, tick), "fillStyle = #ffffff");
});

test("B2 a bar's value sits past the end of the bar, above an up bar and "
	+ "below a down bar", () =>
{
	/* 1. band 0 at -7 dB, band 1 at +7 dB, values shown on the picture */
	const s = stats_with({ heard: true, bal: [-7, 7, 0, 0, 0, 0, 0, 0] });
	const made = make({
		carries_values: () => true,
		feed: {
			...fake_feed(),
			stats: () => s,
			balance_display: () => new Float64Array([-7, 7, 0, 0, 0, 0, 0, 0]),
		},
	});
	const log = made.deps.bal.log;

	tile(made, "bal").draw(0, 0);
	/* 2. centre 44, half 32: a 7 dB bar is 18.67 long; 1 px past its end */
	const at = (txt: string) =>
	{
		const m = new RegExp(`^fillText\\(${txt}, [\\d.]+, ([\\d.]+)\\)$`);
		const hit = log.find((e) => m.test(e));

		assert.ok(hit, `no value ${txt}`);
		return Number((m.exec(hit) as RegExpExecArray)[1]);
	};

	assert.ok(Math.abs(at("-7") - (44 + 32 * 7 / 12 + 1)) < 0.01);
	assert.ok(Math.abs(at("\\+7") - (44 - 32 * 7 / 12 - 1)) < 0.01);
});

test("B2 a value whose spot the library median's tick would strike sits 3 px "
	+ "past the tick instead; a tick away from it moves nothing", () =>
{
	/* 1. bars down and up, each with a median near its value or far off */
	const bal = [-7, 7, -7, 4, -4, 7, 0, 0];
	const s = stats_with({ heard: true, bal });
	const made = make({
		carries_values: () => true,
		feed: {
			...fake_feed(),
			stats: () => s,
			balance_display: () => new Float64Array(bal),
		},
		library: {
			...fake_library(),
			balance_medians: () => [-7.5, 8, -10.5, 0, -12, 6.5, 0, 0],
		},
	});
	const log = made.deps.bal.log;

	tile(made, "bal").draw(0, 0);
	/* 2. the y of band b's value (centre 44, half 32, slots of 25 px) */
	const value_y = (b: number): number =>
	{
		const m = new RegExp(`^fillText\\([-+]\\d+, ${b * 25 + 12.5}, `
			+ "([\\d.]+)\\)$");
		const hit = log.find((e) => m.test(e));

		assert.ok(hit, `no value on band ${b}`);
		return Number((m.exec(hit) as RegExpExecArray)[1]);
	};
	const tick = (db: number): number => 44 - (db / 12) * 32;
	const end = 32 * 7 / 12 + 1;
	const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

	/* 3. the tick across the text's near edge, its middle, its far side:
		the value goes 3 px past the tick (down: below, up: above) */
	assert.ok(near(value_y(0), tick(-7.5) + 3), String(value_y(0)));
	assert.ok(near(value_y(1), tick(8) - 3), String(value_y(1)));
	assert.ok(near(value_y(2), tick(-10.5) + 3), String(value_y(2)));
	/* 4. the tick at the centre line, far past the text, or inside the bar
		more than 2 px from the text: the value stays just past the bar */
	assert.ok(near(value_y(3), 44 - 32 * 4 / 12 - 1), String(value_y(3)));
	assert.ok(near(value_y(4), 44 + 32 * 4 / 12 + 1), String(value_y(4)));
	assert.ok(near(value_y(5), 44 - end), String(value_y(5)));
});

test("B2 names shorten on a narrow tile", () =>
{
	const log: t_call[] = [];
	const canvas = fake_canvas(100, 100, log);
	const made = make({
		canvas,
		ctx: canvas.getContext("2d") as CanvasRenderingContext2D,
		feed: { ...fake_feed(), stats: () => stats_with({ heard: true }) },
	});

	tile(made, "bal").draw(0, 0);
	assert.ok(log.some((e) => e.startsWith("fillText(su, ")));
	assert.ok(!log.some((e) => e.startsWith("fillText(sub, ")));
});

test("B3 view for tone: parts [bright, texture] and [centroid Hz, roll …, "
	+ "flat …]; for balance: the hot words or [even], the top 3 deviations, "
	+ "level 2 above 9 dB, 1 above 6.", () =>
{
	const made = make();
	const tone = tile(made, "tone");
	const bal = tile(made, "bal");
	const s = stats_with({
		heard: true, centroid: 3221.35, flatness: 0.292,
		rolloff: 16427.96, bal: [10, 7, 0, -7, 0, 0, 0, 0],
	});

	assert.deepEqual(tone.view(s), {
		em: ["bright", "noisy"],
		nums: ["3221<i>Hz</i>", "<i>roll</i> 16.4k", "<i>flat</i> 0.292"],
		level: 0,
	});
	/* the hot words in band order, the three largest, and level 2 */
	assert.deepEqual(bal.view(s), {
		em: ["boomy sub", "boomy", "hollow"],
		nums: ["<i>sub</i> +10.0", "<i>bass</i> +7.0", "<i>box</i> -7.0"],
		level: 2,
	});
	/* nothing past 6 dB but a 7 dB band: level 1; all within 3 dB: even */
	assert.equal(bal.view({ ...s, bal: [0, 7, 0, 0, 0, 0, 0, 0] }).level, 1);
	assert.deepEqual(bal.view({ ...s, bal: [0, 0, 0, 0, 0, 0, 0, 0] }), {
		em: ["even"],
		nums: ["<i>within ±3 dB of pink</i>"],
		level: 0,
	});
	/* not heard: the balance header and numbers are empty */
	assert.deepEqual(bal.view({ ...s, heard: false }),
		{ em: [], nums: [], level: 0 });
});

test("B4 When stats() is null, then draw shows the empty frame (grid, axes, "
	+ "ticks) and view / cells are not called.", () =>
{
	/* the frame is the page's business to call view and cells; the draw
		must still show the grid, the axis and the names with no stats */
	const ticks: string[] = [];
	const made = make({
		surface: {
			...fake_surface(),
			freq_ticks: () =>
			{
				ticks.push("freq_ticks");
			},
		},
		feed: { ...fake_feed(), stats: () => null },
	});
	const tone = made.deps.tone.log;

	tile(made, "tone").draw(0, 0);
	assert.deepEqual(ticks, ["freq_ticks"]);
	assert.ok(tone.includes("clearRect(0, 0, 200, 100)"));
	assert.ok(tone.includes("fillRect(0, 51, 200, 1)"));
	assert.ok(tone.includes("fillRect(0, 32, 200, 1)"));
	assert.ok(tone.includes("fillRect(0, 71, 200, 1)"));
	assert.ok(!tone.includes("stroke()"));
	assert.ok(!tone.some((e) => e.startsWith("fillText(")));

	tile(made, "bal").draw(0, 0);
	assert.ok(made.deps.bal.log.some((e) => e.startsWith("fillText(sub, ")));
});

test("B5 cells(s) returns the same cells, in the same order and priorities, "
	+ "as the old face* function (compare the h strings and p values on a "
	+ "stats object taken from tests/golden/data/engine_*.json).", () =>
{
	const s = golden_stats();
	const made = make();

	assert.deepEqual(tile(made, "tone").cells(s), [
		{ h: "<i>flatness</i> 0.501", p: 1 },
		{ h: "<i>centroid</i> 3127<i> Hz</i>", p: 0 },
		{ h: "<i>rolloff95</i> 16.5k<i> Hz</i>", p: 0 },
		{ h: "<i>tilt</i> -3.0<i> dB/oct</i>", p: 0 },
		{ h: "<i>bandwidth</i> 18.7k<i> Hz</i>", p: 0 },
		{ h: "<i>bass</i> C#1<i> 34 Hz</i>", p: 2 },
	]);
	/* a steep wall under the top of the plot: the unit is struck through */
	const wall = tile(made, "tone").cells(
		stats_with({ steep: true, cutoff: 9000 }));

	assert.deepEqual(wall[4], {
		h: "<i>bandwidth</i> 9.00k<i> <s>wall</s></i>", p: 0,
	});
	/* the balance cells, no library median yet */
	assert.deepEqual(tile(made, "bal").cells(s).map((c) => c.h), [
		"<i>sub</i> +0.1", "<i>bass</i> +0.2", "<i>mud</i> -0.1",
		"<i>box</i> -0.1", "<i>honk</i> +0.0", "<i>pres</i> +0.0",
		"<i>sib</i> -0.0", "<i>air</i> -0.0",
	]);
	/* with a median: the unit is the median, signed and rounded */
	const with_median = make({
		library: {
			...fake_library(),
			balance_medians: () => MEDIANS_14,
		},
	});

	assert.equal(tile(with_median, "bal").cells(s)[0].h,
		"<i>sub</i> +0.1<i> /+1</i>");
});

test("B6 readout returns the same text as the old branch of readout() for "
	+ "the same state.", () =>
{
	const s = stats_with({
		heard: true, slope: -2.74, centroid: 3221.35, rolloff: 16427.96,
		bal: [2, 0, 0, 0, 0, 0, 0, 0],
	});
	const made = make({
		feed: {
			...fake_feed(),
			stats: () => s,
			long_term_db: () => flat(-60),
		},
	});
	/* the middle of a 200 px plot: 632 Hz, on the flat line */
	assert.equal(tile(made, "tone").readout(100, 0),
		"632Hz: +0.0 dB vs pink (flat line) · tilt -2.7 dB/oct (pink −3) · "
		+ "centroid 3221 Hz = bright (dark <700 · warm <1.4k · balanced <2.8k "
		+ "· bright <4.5k) · 95% of energy below 16.4kHz");
	/* the left edge of the balance tile: band sub, with no median */
	assert.equal(tile(made, "bal").readout(0, 0),
		'sub 20–60 Hz: +2.0 dB vs the mix\'s per-octave mean — '
		+ '"boomy sub" above +6, "no sub" below −6');
	/* with the library median of that band, and no stats, nothing */
	const with_median = make({
		feed: { ...fake_feed(), stats: () => s },
		library: {
			...fake_library(),
			balance_medians: () => MEDIANS_14,
		},
	});

	assert.ok(tile(with_median, "bal").readout(0, 0).endsWith(
		" · your median +1.4"));
	const none = make({ feed: { ...fake_feed(), stats: () => null } });

	assert.equal(tile(none, "tone").readout(100, 0), "");
	assert.equal(tile(none, "bal").readout(0, 0), "");
});
