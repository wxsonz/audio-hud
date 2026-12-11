// Tests of ui/tile_rhythm, one per behaviour of its CONTRACT.md (PROOF-2).
// Stats come from the golden of the old engine, except the necklace: that is
// a fixed one below, so the tests do not move when the necklace is
// re-recorded. Expected strings are the ones the old hud.ts code builds,
// worked out by hand from its source.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/tile_rhythm/index.ts";
import { golden_read } from "../../golden/golden.ts";
import
{
	fake_canvas, fake_surface, fake_tile_deps,
} from "../../support/ui_fakes.ts";
import type
{
	t_neck, t_stats, t_tempo_view, t_tile,
} from "../../../shared/index.ts";
import type { t_tile_deps } from "../../../shared/ui_context.ts";

type t_golden_point = { stats: Record<string, unknown>; tempo: object };

/* the golden has NaN as the string "NaN"; turn those back */
function revive(v: unknown): unknown
{
	if (v === "NaN")
		return NaN;
	if (Array.isArray(v))
		return v.map(revive);
	if (v && typeof v === "object")
	{
		const out: Record<string, unknown> = {};

		for (const [k, x] of Object.entries(v))
			out[k] = revive(x);
		return out;
	}
	return v;
}

/* a locked 16-step necklace of steady eighths, every layer named E(8,8): the
 * old engine's at the end of the 128 BPM drums run (bands rounded) */
const NECK: t_neck =
{
	steps: 16,
	bands: [
		[
			1, 0.026, 0.861, 0, 0.746, 0.013, 0.722, 0.018,
			0.773, 0.021, 0.685, 0.004, 0.882, 0.02, 0.673, 0.012,
		],
		[
			1, 0.089, 0.965, 0.001, 0.787, 0.043, 0.81, 0.057,
			0.774, 0.046, 0.695, 0, 0.959, 0.044, 0.77, 0.057,
		],
		[
			1, 0.092, 0.896, 0.002, 0.728, 0.04, 0.788, 0.067,
			0.755, 0.046, 0.648, 0, 0.879, 0.036, 0.75, 0.06,
		],
	],
	active: [0, 1, 2].map(() => [0, 2, 4, 6, 8, 10, 12, 14]),
	names: ["E(8,8)", "E(8,8)", "E(8,8)"],
	groove: "E(8,8)",
	sinceBar: 0.477515625,
	barS: 1.875,
};

/* the last checkpoint of the 128 BPM drums run: locked, 16 step necklace */
function drums(): { stats: t_stats; tempo: t_tempo_view }
{
	const run = golden_read("engine_drums_128_bpm") as
		{ checkpoints: t_golden_point[] };
	const point = revive(run.checkpoints[run.checkpoints.length - 1]) as
		t_golden_point;
	const tempo = point.tempo as Record<string, unknown>;

	return {
		stats: { ...point.stats, neck: NECK } as unknown as t_stats,
		tempo: {
			...tempo, votes: Float32Array.from(tempo.votes as number[]),
		} as unknown as t_tempo_view,
	};
}

type t_over = Partial<t_tile_deps>;

/* both tiles on one set of deps; the log has every canvas call */
function make(over: t_over = {}): { rhythm: t_tile; neck: t_tile;
	log: string[]; deps: t_tile_deps }
{
	const deps = fake_tile_deps("rhythm", over);
	const [rhythm, neck] = folder.tile_rhythm_create(
		(id) => ({ ...deps, id }));

	return { rhythm, neck, log: deps.log, deps };
}

/* the same on a canvas 100 wide and 200 high: a tile higher than wide */
function make_high(over: t_over = {}): ReturnType<typeof make>
{
	const log: string[] = [];
	const canvas = fake_canvas(100, 200, log);
	const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

	return { ...make({ ...over, canvas, ctx }), log };
}

/* feed pieces for a locked drum loop; beat at 10000 ms, bar 2000 ms */
function locked_feed(stats: t_stats | null, tempo: t_tempo_view | null)
{
	const base = fake_tile_deps("x").feed;

	return {
		...base,
		stats: () => stats,
		tempo: () => tempo,
		beat_wall_ms: () => 10000,
		bar_wall_ms: () => 5000,
		bar_ms: () => 2000,
	};
}

/* the numbers inside a logged call such as "fillRect(1, 2, 3, 4)" */
function nums(call: string): number[]
{
	return call.slice(call.indexOf("(") + 1, -1).split(", ").map(Number);
}

function calls(log: string[], name: string): number[][]
{
	return log.filter((l) => l.startsWith(`${name}(`)).map(nums);
}

function near(a: number, b: number): boolean
{
	return Math.abs(a - b) < 1e-6;
}

test("B1 onset 4 s scaled to max, beat grid lines, vote colours", () =>
{
	/* 1. the onset function: one burst of 5 in a flat 0 */
	const values = new Float32Array(1024);

	values[374] = 5;
	const odf = make({
		feed: {
			...fake_tile_deps("x").feed, odf: () => ({ values, count: 375 }),
		},
	});

	odf.rhythm.draw(10200, 0.016);
	const heights = calls(odf.log, "fillRect").filter((r) => r[3] === 67);

	assert.deepEqual(heights, [[117, 0, 1, 67]]);
	/* 2. the grid: a line per predicted beat of the last 4 s (500 ms apart) */
	const { stats, tempo } = drums();
	const period = { ...tempo, period: 0.5, locked: 128, challengeN: 2 };
	const grid = make({ feed: locked_feed(stats, period) });

	grid.rhythm.draw(10200, 0.016);
	const lines = calls(grid.log, "fillRect")
		.filter((r) => r[1] === 0 && r[2] === 1 && r[3] === 67);

	assert.equal(lines.length, 8);
	assert.ok(near(lines[0][0], 118 - (200 / 4000) * 118));
	assert.ok(near(lines[1][0], 118 - (700 / 4000) * 118));
	/* 3. the votes: locked 128 accent, challenger 140 warn, 100 dim */
	const votes = new Float32Array(tempo.votes.length);

	votes[128 - 60] = 1;
	votes[140 - 60] = 0.5;
	votes[100 - 60] = 0.5;
	const bars = make({
		feed: locked_feed(stats, {
			...tempo, votes, locked: 128, challenger: 140, challengeN: 2,
		}),
	});

	bars.rhythm.draw(10200, 0.016);
	const styled: [string, number[]][] = [];
	let style = "";

	for (const l of bars.log)
	{
		if (l.startsWith("fillStyle = "))
			style = l.slice(12);
		if (l.startsWith("fillRect(") && nums(l)[3] > 0 && nums(l)[3] <= 21)
			styled.push([style, nums(l)]);
	}
	const by_style = (s: string) => styled.filter((p) => p[0] === s);
	const accent = by_style("#ffb23c").filter((p) => p[1][3] === 21);
	const warn = by_style("#ffff00");
	const dim = by_style("rgba(#aaaaaa,0.6)");

	assert.ok(near(accent[0][1][0], ((128 - 60) / 200) * 118));
	assert.equal(accent[0][1][1], 70);
	assert.deepEqual([warn.length, warn[0][1][3]], [1, 10.5]);
	assert.deepEqual([dim.length, dim[0][1][3]], [1, 10.5]);
});

test("B2 pulse is exp(-phase * 6) of the beat phase, shows the BPM", () =>
{
	const { stats, tempo } = drums();
	const period = { ...tempo, period: 0.5 };
	/* 100 ms after the beat: phase 0.2 */
	const early = make({ feed: locked_feed(stats, period) });

	early.rhythm.draw(10100, 0.016);
	const pulse = Math.exp(-0.2 * 6);

	const disc = `fillStyle = rgba(#ffb23c,${0.1 + 0.85 * pulse})`;
	const ring = `strokeStyle = rgba(#ffffff,${0.25 + 0.5 * pulse})`;

	assert.ok(early.log.includes(disc));
	assert.ok(early.log.includes(ring));
	const i = early.log.indexOf("fillText(128, 162, 50)");

	assert.ok(i > 0);
	assert.equal(early.log[i - 1], "fillStyle = #ffffff");
	/* on the beat the pulse is 1 and the number turns to the background */
	const on = make({ feed: locked_feed(stats, period) });

	on.rhythm.draw(10000, 0.016);
	const j = on.log.indexOf("fillText(128, 162, 50)");

	assert.equal(on.log[j - 1], "fillStyle = #000000");
	assert.ok(on.log.includes("fillStyle = rgba(#ffb23c,0.95)"));
});

test("B3 necklace: three rings, lit steps, playhead, groove name", () =>
{
	const { stats, tempo } = drums();
	const tags: { txt: string; x: number; y: number }[] = [];
	const surface = {
		...fake_surface(),
		tag: (_c: unknown, l: typeof tags[0]) =>
		{
			tags.push(l);
		},
	};
	const feed = locked_feed(stats, tempo);
	const { neck, log } = make({ feed, surface });

	/* 1. a quarter of the way through the bar (2000 ms from 5000) */
	neck.draw(5500, 0.016);
	/* 2. radius is 42: min(200, 100) / 2 - 8 */
	const arcs = calls(log, "arc").filter((a) => a[0] === 100 && a[1] === 50);
	const rings = arcs.map((a) => a[2]).slice(0, 3);

	assert.ok(near(rings[0], 0.42 * 42));
	assert.ok(near(rings[1], 0.68 * 42));
	assert.ok(near(rings[2], 0.94 * 42));
	/* 3. 8 lit dots per layer on steps 0 2 4 ... 14 */
	const lit = log.filter((l) => l === "fillStyle = #ff0000");

	assert.equal(lit.length, 8);
	/* 4. the playhead: accent line from the centre to angle 0 (to the right) */
	const at = log.indexOf("strokeStyle = rgba(#ffb23c,0.85)");
	const to = nums(log.slice(at).find((l) => l.startsWith("lineTo("))!);

	assert.ok(near(to[0], 142));
	assert.ok(near(to[1], 50));
	/* 5. the groove name is the header's: a tile 200 wide has room for
	 * "E(8,8)" there, so the picture does not say it again */
	assert.equal(tags.length, 0);
	/* 6. a name the header has no room for is not written across the
	 * ring either: this tile has no room under it */
	const groove = "Four on the floor";
	const long = { ...stats, neck: { ...stats.neck!, groove } };
	const two = make({ feed: locked_feed(long, tempo), surface });

	two.neck.draw(5500, 0.016);
	assert.equal(tags.length, 0);
	/* 7. it is under the ring (which ends at y = 142) on a tile high
	 * enough, broken at the space nearest its middle */
	const high = make_high({ feed: locked_feed(long, tempo), surface });

	high.neck.draw(5500, 0.016);
	assert.deepEqual(tags.map((t) => [t.txt, t.x, t.y]),
		[["Four on", 50, 154], ["the floor", 50, 166]]);
	/* 8. with the cells shown the header is wider than the picture and
	 * the cells name the layers: the same tile writes no name */
	tags.length = 0;
	const cells = make_high({
		feed: locked_feed(long, tempo), surface, carries_values: () => true,
	});

	cells.neck.draw(5500, 0.016);
	assert.equal(tags.length, 0);
});

test("B4 view: tempo word and BPM line; groove and layer names", () =>
{
	const { stats, tempo } = drums();
	const view = (s: t_stats, t: t_tempo_view | null = tempo) =>
		make({ feed: locked_feed(s, t) }).rhythm.view(s);

	assert.deepEqual(view(stats), {
		em: ["house / techno"],
		nums: ["128 <i>BPM</i>", "<i>locked</i>", "<i>raw</i> 128.0"],
		level: 0,
	});
	assert.deepEqual(view({ ...stats, bpm: NaN }).em, []);
	assert.deepEqual(view({ ...stats, bpm: NaN }).nums,
		["", "<i>listening…</i>", "<i>raw</i> 128.0"]);
	assert.equal(view({ ...stats, challengeN: 2, challenger: 140 }).nums[1],
		"<i>holding · 140?</i>");
	const doubled = new Float32Array(tempo.votes);

	doubled[256 - 60] = 0.8;
	assert.equal(view(stats, { ...tempo, votes: doubled }).nums[1],
		"<i>locked · feels</i> 256");
	/* the neck: a part a layer, and the groove's name in its parts */
	const { neck } = make({ feed: locked_feed(stats, tempo) });

	assert.deepEqual(neck.view(stats), {
		em: ["E(8,8)"],
		nums: ["<i>low</i> E(8,8)", "<i>mid</i> E(8,8)", "<i>high</i> E(8,8)"],
		level: 0,
	});
	assert.deepEqual(neck.view({ ...stats, neck: null }), {
		em: [], nums: ["<i>needs a tempo lock</i>"], level: 0,
	});
	const named = { ...stats.neck!, names: ["four", "", "clave"],
		groove: "four on the floor + backbeat" };

	assert.deepEqual(neck.view({ ...stats, neck: named }).nums,
		["<i>low</i> four", "<i>mid</i> 8 hits", "<i>high</i> clave"]);
	assert.deepEqual(neck.view({ ...stats, neck: named }).em,
		["four on the floor", "backbeat"]);
});

test("B5 readout: votes strip, onset plot, pulse; neck step", () =>
{
	const { stats, tempo } = drums();
	const votes = new Float32Array(tempo.votes.length);

	votes[100] = 0.25;
	/* 200 x 100 canvas: plot 118 wide, votes strip below y = 70 */
	const t = make({
		feed: locked_feed(stats, { ...tempo, votes }),
		view: { ...fake_tile_deps("x").view, offset_ms: () => 5 },
	});

	assert.equal(t.rhythm.readout(59, 90),
		"160 BPM · vote 0.25 · prior 1.09 (likes ~140 and common tempos)"
		+ " · lock needs 2 s and +15%");
	assert.equal(t.rhythm.readout(50, 10),
		"onset function (spectral flux) for the last 4 s"
		+ " · lines = predicted beat grid");
	assert.equal(t.rhythm.readout(150, 50),
		"pulse flashes on each predicted beat · visual offset +5 ms"
		+ " (, and . to shift by 5)");
	/* the neck: the step right of the top, 1 of 4 sixteenths into beat 1 */
	assert.equal(t.neck.readout(115.3, 13.1),
		"step 2/16 (1e) · low/mid/high 3/9/9% · low: E(8,8) · mid: E(8,8)"
		+ " · high: E(8,8)");
});

test("B6 without stats draw shows the empty frame", () =>
{
	const t = make();

	t.rhythm.draw(1000, 0.016);
	t.neck.draw(1000, 0.016);
	/* rhythm: the votes strip, the BPM ticks and a dash for the BPM */
	for (const tick of ["80", "120", "160", "200", "240"])
		assert.ok(t.log.some((l) => l.startsWith(`fillText(${tick}, `)), tick);
	assert.ok(t.log.some((l) => l.startsWith("fillText(…, ")));
	assert.ok(t.log.includes("fillRect(0, 70, 118, 30)"));
	/* neck: the rings and the reason it is empty; no playhead, no dots */
	assert.equal(calls(t.log, "arc").filter((a) => a[0] === 100).length, 3);
	assert.ok(t.log.some((l) => l.startsWith("fillText(needs a tempo lock, ")));
	assert.equal(calls(t.log, "lineTo").length, 4);
	assert.equal(
		t.neck.readout(100, 10), "rhythm necklace: needs a tempo lock");
});

test("B7 cells equal the old faceRhythm and faceNeck", () =>
{
	const { stats, tempo } = drums();
	const t = make({ feed: locked_feed(stats, tempo) });

	/* the time of the last draw is what 'next' counts from (beat at 10000) */
	t.rhythm.draw(10000 - 200, 0.016);
	const cells = t.rhythm.cells(stats);

	assert.deepEqual(cells.map((c) => c.p),
		[0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3]);
	assert.deepEqual(cells.map((c) => c.h), [
		"<i>BPM</i> <b>128</b>",
		"<b>locked</b>",
		"<i>conf</i> 0.89",
		"<i>feels</i> 1×",
		"<i>raw</i> 128.0",
		"<i>swing</i> 52%",
		"<i>meter</i> 4/4",
		"<i>onsets</i> 4.3<i> /s</i>",
		"<i>peak</i> 5<i> /s</i>",
		"<i>±</i> 0.01",
		"<i>½/2×</i> 64/256",
		"<i>period</i> 469<i> ms</i>",
		"<i>next</i> 0.20<i> s</i>",
		"<i>offset</i> +0<i> ms</i>",
		"<i>vote</i> 128<i> 1.00</i>",
		"<i>vote</i> 127<i> 0.74</i>",
	]);
	/* before the first draw there is no time, so 'next' is a dash */
	const fresh = make({ feed: locked_feed(stats, tempo) });

	assert.equal(fresh.rhythm.cells(stats)[12].h, "<i>next</i> –<i> s</i>");
	/* not locked, and holding */
	assert.deepEqual(
		t.rhythm.cells({ ...stats, bpm: NaN }).slice(0, 2).map((c) => c.h),
		["<i>BPM</i> …", "<i>listening</i>"]);
	assert.equal(
		t.rhythm.cells({ ...stats, challengeN: 1, challenger: 140 })[1].h,
		"<s>holding 140?</s>");
	/* the neck */
	const neck = t.neck.cells(stats);

	assert.deepEqual(neck.map((c) => [c.h, c.p]), [
		["<i>groove</i> <b>E(8,8)</b>", 0],
		["<i>low</i> E(8,8)", 1],
		["<i>mid</i> E(8,8)", 1],
		["<i>high</i> E(8,8)", 1],
		["<i>swing</i> 52%", 2],
		["<i>bar</i> 16 steps<i> @128</i>", 3],
	]);
	assert.deepEqual(
		t.neck.cells({ ...stats, neck: null }).map((c) => c.h),
		["<i>groove</i> –", "<i>low</i> –", "<i>mid</i> –", "<i>high</i> –",
			"<i>swing</i> 52%", "<i>bar</i> –<i> @128</i>"]);
});

test("B8 readout equals the old readout branches", () =>
{
	const { stats, tempo } = drums();
	const t = make({ feed: locked_feed(stats, tempo) });

	/* neck: straight up is step 1 (label 1), a quarter turn is step 5 (2) */
	assert.equal(t.neck.readout(100, 10),
		"step 1/16 (1) · low/mid/high 100/100/100% · low: E(8,8)"
		+ " · mid: E(8,8) · high: E(8,8)");
	assert.ok(t.neck.readout(150, 50).startsWith("step 5/16 (2) · "));
	/* a 12 step bar counts beats in thirds: step 4 of 12 is the last
	 * sixteenth of beat 1 */
	const waltz = { ...stats.neck!, steps: 12, bands: stats.neck!.bands.map(
		(b) => b.slice(0, 12)) };
	const w = make({ feed: locked_feed({ ...stats, neck: waltz }, tempo) });

	assert.ok(w.neck.readout(150, 50).startsWith("step 4/12 (1a) · "));
	/* rhythm: the pulse part at the right, the plot in the middle */
	assert.ok(t.rhythm.readout(190, 20).startsWith("pulse flashes on each"));
	assert.ok(t.rhythm.readout(10, 20).startsWith("onset function"));
	/* the create call hands one tile per id, in order */
	assert.deepEqual(folder.tile_rhythm_create((id) =>
		({ ...fake_tile_deps(id) })).map((x) => x.id), ["rhythm", "neck"]);
});

test("B9 the hand passing a lit dot swells it and sends out a ring", () =>
{
	const { stats, tempo } = drums();
	/* the low ring is 0.42 * 42 out; step 4 sits at angle 0 (to the right);
	 * its band is 0.746, so its dot is 1 + 2.2 * 0.746 px */
	const x = 100 + 0.42 * 42;
	const dot = 1 + 2.2 * 0.746;
	const at_step4 = (log: string[]): number[][] =>
		calls(log, "arc").filter((a) => near(a[0], x) && near(a[1], 50));

	/* 1. at the pass (5500 ms, a quarter of the bar): glow, ring at the dot,
	 * the dot itself 1.9 times its size */
	const now = make({ feed: locked_feed(stats, tempo) });

	now.neck.draw(5500, 0.016);
	assert.deepEqual(at_step4(now.log).map((a) => a[2]).filter(
		(r) => near(r, dot * 3.2) || near(r, dot) || near(r, dot * 1.9)).length,
	3);
	assert.ok(now.log.includes("strokeStyle = rgba(#ff0000,0.75)"));
	/* 2. half the ring's time later: the ring is 3/4 of the way out and a
	 * quarter as bright */
	const later = make({ feed: locked_feed(stats, tempo) });

	later.neck.draw(5670, 0.016);
	assert.ok(at_step4(later.log).some((a) => near(a[2], dot + 0.75 * 9)));
	const red = "strokeStyle = rgba(#ff0000,";
	const alphas = later.log.filter((l) => l.startsWith(red))
		.map((l) => Number(l.slice(red.length, -1)));

	assert.ok(alphas.some((a) => near(a, 0.1875)));
	/* 3. without a bar clock nothing swells and no ring is drawn */
	const still = make({ feed: { ...locked_feed(stats, tempo),
		bar_ms: () => NaN } });

	still.neck.draw(5500, 0.016);
	assert.deepEqual(at_step4(still.log).map((a) => a[2]), [dot]);
});

test(
	"B10 On a tile higher than wide the pulse has a row above; the plot " +
	"and the votes take the whole width",
	() =>
{
	/* 1. 100 x 200: the pulse square is 38, its disc centred in the row */
	const { stats, tempo } = drums();
	const t = make_high({
		feed: locked_feed(stats, tempo),
		view: { ...fake_tile_deps("x").view, offset_ms: () => 0 },
	});

	t.rhythm.draw(10100, 0.016);
	const disc = calls(t.log, "arc")[0];

	assert.deepEqual(disc.slice(0, 2), [50, 19]);
	assert.ok(near(disc[2], 38 * 0.4));
	/* 2. the plot starts under it (y = 42) and nothing of it is higher;
	 * the votes strip is as wide as the tile */
	const rects = calls(t.log, "fillRect");
	const strip = rects.find((r) => r[2] === 100);

	assert.ok(strip && near(strip[1] + strip[3], 200), "the votes strip");
	assert.ok(rects.every((r) => r[1] >= 42 - 1e-9), "nothing over the row");
	/* 3. the pointer: the row is the pulse, under it the plot to the edge */
	assert.match(t.rhythm.readout(90, 10), /^pulse flashes/);
	assert.match(t.rhythm.readout(90, 100), /^onset function/);
	assert.match(t.rhythm.readout(90, 190), /BPM · vote/);
});
