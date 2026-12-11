// Tests of ui/tile_loudness, one per behaviour of its CONTRACT.md (PROOF-2).
// The canvas is 199 x 48 css px at ratio 1: one step is one px, and a level
// of v dB sits at y = 3 - v (within float noise), so the numbers read easily.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tile_loudness_create } from "../../../ui/tile_loudness/index.ts";
import {
	fake_canvas, fake_feed, fake_surface, fake_tile_deps,
} from "../../support/ui_fakes.ts";
import { golden_read } from "../../golden/golden.ts";
import type { t_stats } from "../../../shared/index.ts";
import type {
	t_feed_view, t_loudness_history, t_surface_view, t_tile_deps,
} from "../../../shared/ui_context.ts";

/* the history ring length the feed uses: 20 s at 100 ms a step */
const RING = 200;

type t_golden = { checkpoints: { stats: t_stats }[] };

/* the last stats snapshot of a golden engine run: real numbers, all finite */
function golden_stats(): t_stats
{
	const g = golden_read("engine_drums_128_bpm") as t_golden;

	return g.checkpoints[g.checkpoints.length - 1].stats;
}

/* a surface whose tag writes its text as fillText, so labels reach the log */
function surface_with_text(): t_surface_view
{
	return {
		...fake_surface(1),
		tag: (ctx, label) => ctx.fillText(label.txt, label.x, label.y),
	};
}

/* the feed's loudness ring: `m.length` samples, newest last, the rest empty */
function history(
	m: number[], s: number[], p: number[]): t_loudness_history
{
	const ring = (xs: number[]): Float64Array =>
	{
		const arr = new Float64Array(RING).fill(-Infinity);

		arr.set(xs);
		return arr;
	};

	return { m: ring(m), s: ring(s), p: ring(p), count: m.length };
}

/* a feed that answers with this history and these stats */
function feed_with(hist: t_loudness_history, s: t_stats | null): t_feed_view
{
	return { ...fake_feed(), stats: () => s, loudness_history: () => hist };
}

/* the tile's deps on a 199 x 75 canvas that logs every call: under the
 * legend's row (16 px) the history is 56 px high, 2 px a dB down to -28 */
function loud_deps(over: Partial<t_tile_deps>):
	{ deps: t_tile_deps; log: string[] }
{
	/* 1. the fake's own log is kept, and the canvas writes into it */
	const base = fake_tile_deps("loud", {
		surface: surface_with_text(),
		...over,
	});
	const canvas = fake_canvas(199, 75, base.log);
	const deps: t_tile_deps = {
		...base,
		canvas,
		ctx: canvas.getContext("2d") as CanvasRenderingContext2D,
	};

	return { deps, log: base.log };
}

/* the text of each fillText in the log, in order */
function texts(log: string[]): string[]
{
	return log
		.filter((e) => e.startsWith("fillText("))
		.map((e) => e.slice("fillText(".length).split(", ")[0]);
}

/* the log up to `marker`, from the beginPath() that opened its path */
function path_before(log: string[], marker: string): string[]
{
	const end = log.indexOf(marker);
	const begin = log.lastIndexOf("beginPath()", end);

	return log.slice(begin, end);
}

/* the (x, y) of each moveTo and lineTo, in order */
function points(segment: string[]): [number, number][]
{
	return segment
		.filter((e) => e.startsWith("moveTo(") || e.startsWith("lineTo("))
		.map((e) =>
		{
			const args = e.slice(e.indexOf("(") + 1, -1).split(", ");

			return [Number(args[0]), Number(args[1])];
		});
}

function near(a: number, b: number): boolean
{
	return Math.abs(a - b) < 1e-9;
}

test(
	"B1 The history draws M (accent), S (fg) and peak (subtle) "
	+ "over 20 s at 100 ms steps, the peak held 400 ms; the area "
	+ "between peak and M is shaded; I is a dashed line; the LRA "
	+ "band is shaded; rules at 0, -14 (accent), -28.",
	() =>
{
	/* 1. five samples: the peak dips after the first, so its hold lifts the
		first four to -10 and only the last one drops to -30 */
	const hist = history(
		[-20, -20, -20, -20, -20],
		[-20, -20, -20, -20, -20],
		[-10, -30, -30, -30, -30]);
	const stats = { ...golden_stats(), I: -23, lraLo: -24, lraHi: -18 };
	const { deps, log } = loud_deps({ feed: feed_with(hist, stats) });

	tile_loudness_create(() => deps)[0].draw(0, 0.1);
	/* 2. the rules, the -14 one in accent: y = 16 - 2 v at this scale */
	assert.ok(log.includes("fillStyle = rgba(#ffb23c,0.35)"));
	assert.ok(log.includes("fillRect(0, 44, 199, 1)"));
	assert.ok(log.includes("fillRect(0, 16, 199, 1)"));
	assert.ok(log.includes("fillRect(0, 72, 199, 1)"));
	/* 3. the LRA band and the shaded gap between peak and M */
	assert.ok(log.some((e) => e.startsWith("fillRect(0, 52")
		&& e.includes(", 199, 12")));
	assert.ok(log.includes("fillStyle = rgba(#ffb23c,0.16)"));
	assert.ok(log.includes("closePath()"));
	/* 4. the peak is held: the first four points sit at -10, the last at -30 */
	const peak = points(path_before(log, "strokeStyle = rgba(#aaaaaa,0.7)"));

	assert.equal(peak.length, 5);
	for (let i = 0; i < 4; i++)
		assert.ok(near(peak[i][1], 36), `held point ${i} at -10 dB`);
	assert.ok(near(peak[4][1], 72), "under the scale: at its bottom");
	assert.equal(peak[4][0], 199);
	/* 5. the draw order: peak under S under M, the I line dashed */
	const at = (e: string): number => log.indexOf(e);

	const peak_at = at("strokeStyle = rgba(#aaaaaa,0.7)");
	const s_at = at("strokeStyle = #ffffff");

	assert.ok(peak_at < s_at);
	assert.ok(s_at < at("strokeStyle = #ffb23c"));
	assert.ok(log.includes("lineWidth = 1.5"));
	assert.ok(log.includes("setLineDash(4,3)"));
	/* 6. the rule labels and the I value, then the legend without values */
	const shown = texts(log);

	assert.ok(shown.includes("0"));
	assert.ok(shown.includes("−14 stream"));
	assert.ok(shown.includes("−28"));
	assert.ok(shown.includes("I -23.0"));
	assert.ok(shown.includes("peak"));
	assert.ok(shown.includes("▒ LRA"));
	assert.ok(!shown.includes("gap = punch"));
});

test(
	"B2 view says clipping! when clips, over 0 dBTP when TPmax "
	+ "above 0, else the PLR word; level 2 for clips or over, 1 "
	+ "when PLR is under 8, else 0.",
	() =>
{
	/* 1. the golden stats: TPmax -0.35, PLR 18.7, no clips */
	const base = golden_stats();
	const { deps } = loud_deps({ feed: feed_with(history([], [], []), base) });
	const tile = tile_loudness_create(() => deps)[0];

	assert.deepEqual(tile.view(base), {
		em: ["very dynamic"],
		nums: [
			"<i>M</i> -19.3", "<i>S</i> -19.5", "<i>I</i> -19.0",
			"<i>LRA</i> 0.8", "<i>TP</i> -0.4", "<i>stream</i> ↑5.0",
		],
		level: 0,
	});
	/* 2. clipping beats everything and is level 2 */
	assert.deepEqual(tile.view({ ...base, clips: 2 }), {
		em: ["clipping!"], nums: tile.view(base).nums, level: 2,
	});
	/* 3. a true peak above 0 dBTP is level 2 too */
	assert.deepEqual(tile.view({ ...base, TPmax: 0.5 }).em, ["over 0 dBTP"]);
	assert.equal(tile.view({ ...base, TPmax: 0.5 }).level, 2);
	/* 4. PLR under 8 is crushed, level 1 */
	const quiet = tile.view({ ...base, PLR: 7 });

	assert.deepEqual([quiet.em, quiet.level], [["crushed"], 1]);
});

test(
	"B3 When stats() is null, then draw shows the empty frame "
	+ "(grid, axes, ticks) and view / cells are not called.",
	() =>
{
	/* 1. no stats yet: the feed has an empty history and stats() is null */
	const feed = feed_with(history([], [], []), null);
	const { deps, log } = loud_deps({ feed });

	tile_loudness_create(() => deps)[0].draw(0, 0.1);
	/* 2. the frame is there: cleared, rules, the labels on the right */
	assert.ok(log.includes("clearRect(0, 0, 199, 75)"));
	assert.ok(log.includes("fillRect(0, 44, 199, 1)"));
	assert.ok(texts(log).includes("0"));
	assert.ok(texts(log).includes("−28"));
	/* 3. no history, no band, no I line: nothing is stroked or dashed */
	assert.ok(!log.some((e) => e.startsWith("lineTo(")));
	assert.ok(!log.includes("setLineDash(4,3)"));
	assert.ok(!texts(log).some((t) => t.startsWith("I ")));
});

test(
	"B4 cells(s) returns the same cells, in the same order and "
	+ "priorities, as the old faceLoud function, on the stats of "
	+ "engine_drums_128_bpm.",
	() =>
{
	/* 1. the expected cells are the old faceLoud's output on this snapshot;
		no gain and no heard tap, so comp and heard read none and dash */
	const s = golden_stats();
	const { deps } = loud_deps({ feed: feed_with(history([], [], []), s) });
	const tile = tile_loudness_create(() => deps)[0];
	const cell = (h: string, p: number): { h: string; p: number } => ({ h, p });

	assert.deepEqual(tile.cells(s), [
		cell("<i>M</i> -19.3<i> LUFS</i>", 0),
		cell("<i>S</i> -19.5", 0),
		cell("<i>I</i> -19.0", 0),
		cell("<i>TP max</i> -0.4<i> dBTP</i>", 1),
		cell("<i>PLR</i> 18.7", 1),
		cell("<i>LRA</i> 0.8<i> LU</i>", 1),
		cell("<i>PSR</i> 19.2", 2),
		cell("<i>DR</i> 15", 2),
		cell("<i>crest</i> 18.9", 2),
		cell("<i>comp</i> none", 3),
		cell("<i>heard I</i> –", 3),
		cell("<i>heard M</i> –", 3),
		cell("<i>M max</i> -17.8", 3),
		cell("<i>S max</i> -18.7", 3),
		cell("<i>range</i> -19.5…-18.8", 3),
		cell("<i>TP</i> -1.8", 3),
		cell("<i>SPK max</i> -0.9", 3),
		cell("<i>hits</i> 2/s", 3),
		cell("<i>overs</i> 0", 3),
		cell("<i>clips</i> 0", 3),
	]);
});

test(
	"B5 readout returns the same text as the old branch of "
	+ "readout() for the same state: the sample under x, its age "
	+ "and values, or the help text outside the history, and "
	+ "nothing before the first stats.",
	() =>
{
	/* 1. three samples, newest at the right edge: x 197 is 0.2 s ago */
	const hist = history(
		[-20, -21, -22], [-20, -20, -20], [-10, -11, -12]);
	const s = golden_stats();
	const { deps } = loud_deps({ feed: feed_with(hist, s) });
	const tile = tile_loudness_create(() => deps)[0];
	const help = "loudness history (20 s): M = 400 ms, S = 3 s, "
		+ "I = whole track (gated; the last hour of a longer one), "
		+ "shaded = peak-to-M gap";

	assert.equal(tile.readout(199, 0),
		"0.0 s ago · M -22.0 · S -20.0 · peak -12.0 dBTP");
	assert.equal(tile.readout(197, 0),
		"0.2 s ago · M -20.0 · S -20.0 · peak -10.0 dBTP");
	/* 2. left of the history is the help text */
	assert.equal(tile.readout(0, 0), help);
	/* 3. before the first stats there is nothing to say */
	const empty = loud_deps({ feed: feed_with(hist, null) });

	assert.equal(tile_loudness_create(() => empty.deps)[0].readout(199, 0), "");
});

test(
	"B6 When everything shown stays above -26, then the scale ends at -28; "
	+ "when M or S comes lower, it ends at -42, with its rule and label",
	() =>
{
	/* 1. M at -20 all along: 2 px a dB, the last point at 16 + 40 */
	const loud = history([-20, -20], [-18, -18], [-6, -6]);
	const a = loud_deps({ feed: feed_with(loud, golden_stats()) });

	tile_loudness_create(() => a.deps)[0].draw(0, 0.1);
	const m_near = points(path_before(a.log, "strokeStyle = #ffb23c"));

	assert.ok(near(m_near[1][1], 56), `M at ${m_near[1][1]}`);
	assert.ok(!texts(a.log).includes("−42"));
	/* 2. S dips to -30: the same M is at 16 + 20 * 56 / 42, -42 is ruled */
	const quiet = history([-20, -20], [-30, -18], [-6, -6]);
	const b = loud_deps({ feed: feed_with(quiet, golden_stats()) });

	tile_loudness_create(() => b.deps)[0].draw(0, 0.1);
	const m_far = points(path_before(b.log, "strokeStyle = #ffb23c"));

	assert.ok(near(m_far[1][1], 16 + (20 * 56) / 42), `M at ${m_far[1][1]}`);
	assert.ok(b.log.includes("fillRect(0, 72, 199, 1)"), "the -42 rule");
	assert.ok(texts(b.log).includes("−42"));
});

test(
	"B7 The legend has the top row to itself: no rule, band or line of "
	+ "the history is drawn above y = 16, even at 0 dB",
	() =>
{
	const hot = history([-3, -3], [-4, -4], [0, 0]);
	const stats = { ...golden_stats(), I: -5, lraLo: -6, lraHi: -1 };
	const { deps, log } = loud_deps({ feed: feed_with(hot, stats) });

	tile_loudness_create(() => deps)[0].draw(0, 0.1);
	const ys = log
		.filter((e) => /^(moveTo|lineTo|fillRect)\(/.test(e))
		.map((e) => parseFloat(e.slice(e.indexOf("(") + 1).split(", ")[1]));
	const legend = log.find((e) => e.startsWith("fillText(peak"));

	assert.ok(Math.min(...ys) >= 16, `highest at y = ${Math.min(...ys)}`);
	assert.equal(legend?.split(", ")[2], "7.5)", "the legend in its row");
});
