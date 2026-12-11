// Tests of ui/tile_chain, one per behaviour of its CONTRACT.md (PROOF-2).
// The expected strings and pixel positions are worked out from the old code in
// hud.ts (drawChain, faceChain, setTile, readout) and checked by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/tile_chain/index.ts";
import { XF_BANDS } from "../../../shared/index.ts";
import type { t_chain, t_chain_ee, t_stats } from "../../../shared/index.ts";
import type {
	t_ee_curve, t_feed_view, t_player_view, t_surface_view, t_tile_deps,
	t_view_view,
} from "../../../shared/ui_context.ts";
import {
	fake_feed, fake_player, fake_surface, fake_tile_deps, fake_view,
} from "../../support/ui_fakes.ts";
import { golden_read } from "../../golden/golden.ts";

/* the final stats of a golden engine run: nothing heard, I about -23 LUFS */
function golden_stats(): t_stats
{
	const run = golden_read("engine_sine_minus_23_loudness_only") as
		{ final: { stats: t_stats } };

	return run.final.stats;
}

/* a measured curve, flat at 0 dB with the given coherence at every band */
function flat_curve(coh: number): t_ee_curve
{
	return {
		h: new Float32Array(XF_BANDS),
		coh: new Float32Array(XF_BANDS).fill(coh),
		delayMs: 12,
	};
}

/* an active stack with the given plugins, and the other fields as Spotify */
function stack_of(over: Partial<t_chain_ee>): t_chain_ee
{
	return {
		present: true, running: true, bypass: false, preset: "Warm",
		plugins: [], source: null, active: true, state: "active", ...over,
	};
}

/* a chain holding only the stack: no stream, graph or sink yet */
function chain_of(ee: t_chain_ee): t_chain
{
	return {
		stream: null, apps: [], graph: null, ee,
		sink: { name: "", desc: "", format: "", rate: 0, latencyMs: null,
			xruns: 0 },
	};
}

/* the options a test sets; the rest are the fakes' defaults */
type t_opts =
{
	stats?: t_stats | null;
	curve?: t_ee_curve | null;
	chain?: t_chain | null;
	tap?: string;
	nerd?: 0 | 1 | 2;
	feed?: Partial<t_feed_view>;
	player?: Partial<t_player_view>;
	view?: Partial<t_view_view>;
	surface?: t_surface_view;
};

/* the chain tile on fakes, with the views the options name */
function tile_with(opts: t_opts)
{
	/* 1. the deps on fakes, the views the options replace */
	const deps: t_tile_deps & { log: string[] } = fake_tile_deps("chain", {
		feed: {
			...fake_feed(),
			stats: () => opts.stats ?? null,
			ee_curve: () => opts.curve ?? null,
			...opts.feed,
		},
		player: {
			...fake_player(),
			chain: () => opts.chain ?? null,
			tap: () => opts.tap ?? "track",
			...opts.player,
		},
		view: {
			...fake_view(),
			nerd_level: () => opts.nerd ?? 1,
			fps: () => 30,
			...opts.view,
		},
		surface: opts.surface ?? fake_surface(),
	});

	/* 2. the tile the folder makes for them */
	const [tile] = folder.tile_chain_create(() => deps);

	return { tile, deps };
}

/* the fillText calls the tile made, as the fake canvas logged them */
function texts(log: string[]): string[]
{
	return log.filter((l) => l.startsWith("fillText("));
}

test("B1 the curve draws 63 segments across 64 bands, opacity from " +
	"coherence", () =>
{
	/* 1. full coherence everywhere: 63 strokes, each at full opacity */
	const full = tile_with({ stats: golden_stats(), curve: flat_curve(1) });

	full.tile.draw(0, 0);
	assert.equal(full.deps.log.filter((l) => l === "stroke()").length,
		XF_BANDS - 1);
	assert.ok(full.deps.log.includes("strokeStyle = rgba(#ffb23c,1)"));

	/* 2. no coherence: the segments are drawn at the 0.15 floor */
	const weak = tile_with({ stats: golden_stats(), curve: flat_curve(0) });

	weak.tile.draw(0, 0);
	assert.ok(weak.deps.log.includes("strokeStyle = rgba(#ffb23c,0.15)"));
});

test("B1 the biggest coherent boost above 0.5 dB is labelled, a smaller one " +
	"not", () =>
{
	/* 1. a +3 dB boost at band 10 (62 Hz) with coherence 1 is labelled */
	const curve = flat_curve(1);
	const labels: { txt: string }[] = [];
	const surface = { ...fake_surface(),
		tag: (_ctx: CanvasRenderingContext2D, label: { txt: string }) =>
		{
			labels.push(label);
		} };

	curve.h[10] = 3;
	tile_with({ stats: golden_stats(), curve, surface }).tile.draw(0, 0);
	assert.deepEqual(labels.map((l) => l.txt), ["+3.0 dB @ 62"]);

	/* 2. a 0.3 dB cut is under the 0.5 dB threshold: no label */
	labels.length = 0;
	curve.h[10] = -0.3;
	tile_with({ stats: golden_stats(), curve, surface }).tile.draw(0, 0);
	assert.deepEqual(labels, []);
});

test("B2 without a curve the note says what to do, only in nerd mode",
	() =>
{
	/* 1. on the track tap the note says the curve is being measured */
	const track = tile_with({ stats: golden_stats(), nerd: 1, tap: "track" });

	track.tile.draw(0, 0);
	assert.ok(texts(track.deps.log).includes(
		"fillText(measuring Easy Effects…, 2, 54)"));

	/* 2. on the heard tap it asks for the track tap */
	const heard = tile_with({ stats: golden_stats(), nerd: 2, tap: "heard" });

	heard.tile.draw(0, 0);
	assert.ok(texts(heard.deps.log).includes(
		"fillText(switch to the track tap (a), 2, 54)"));

	/* 3. outside nerd mode the note is blank: no words are drawn */
	const plain = tile_with({ stats: golden_stats(), nerd: 0, tap: "track" });

	plain.tile.draw(0, 0);
	assert.ok(texts(plain.deps.log).includes("fillText(, 2, 54)"));
	assert.ok(!plain.deps.log.some((l) => l.includes("Easy Effects")));
});

test("B3 view shows the preset with the heard LU difference and the " +
	"numbers in three parts", () =>
{
	/* 1. active stack, heard stream 3 LU above the track: heard +3.0 LU */
	const heard = { M: -20, S: -20, I: -20, TP: 0, TPmax: 0 };
	const { tile } = tile_with({
		stats: golden_stats(),
		chain: chain_of(stack_of({})),
		feed: { dsp_load: () => ({ load: 0.25, dspMs: 1.5, heard }) },
	});
	const shown = tile.view(golden_stats());

	assert.deepEqual(shown, {
		em: ["Warm heard +3.0 LU"],
		nums: ["<i>dsp</i> 1.50<i>ms/hop</i>", "25.0<i>%</i>", "<i>fps</i> 30"],
		level: 0,
	});

	/* 2. not active: the header is the EE state and there is no LU part */
	const off = tile_with({
		stats: golden_stats(),
		chain: chain_of(stack_of({ active: false, state: "bypassed" })),
		feed: { dsp_load: () => ({ load: 0.25, dspMs: 1.5, heard: null }) },
	});

	assert.deepEqual(off.tile.view(golden_stats()).em, ["EE bypassed"]);
});

test("B4 readout lists the plugins in order, bypassed ones marked (off)", () =>
{
	/* 1. no curve yet: the plugins in order, the second one bypassed */
	const plugins = [
		{ id: "1", name: "equalizer", bypass: false },
		{ id: "2", name: "multiband_compressor", bypass: true },
	];
	const none = tile_with({
		chain: chain_of(stack_of({ plugins, preset: "Warm" })),
	});

	assert.equal(none.tile.readout(0, 0), 'Easy Effects "Warm": equalizer → ' +
		"multiband compressor (off) — measuring the curve…");

	/* 2. with a curve: the dB, coherence and alignment at the pointer's band */
	const curve = flat_curve(0.9);

	curve.h[35] = -2.5;
	const measured = tile_with({ curve, stats: golden_stats() });

	assert.match(measured.tile.readout(110, 0),
		/^Easy Effects at 893Hz: -2\.5 dB/);
});

test("B5 with no stats the draw is the empty frame, and view and cells are " +
	"not called", () =>
{
	/* 1. the stats are null: a curve is held but must not be drawn */
	let chain_reads = 0, fps_reads = 0;
	const deps = fake_tile_deps("chain", {
		feed: {
			...fake_feed(),
			stats: () => null,
			ee_curve: () => flat_curve(1),
		},
		player: {
			...fake_player(),
			chain: () =>
			{
				chain_reads++;
				return null;
			},
		},
		view: {
			...fake_view(),
			fps: () =>
			{
				fps_reads++;
				return 0;
			},
		},
	});
	const [tile] = folder.tile_chain_create(() => deps);

	tile.draw(0, 0);

	/* 2. the grid: 2 rules at +-6 dB, 1 at 0 dB, 3 at the frequency ticks */
	assert.equal(deps.log.filter((l) => l.startsWith("fillRect(")).length, 6);
	assert.ok(deps.log.includes("fillText(+12, 2, 1)"));
	assert.equal(deps.log.filter((l) => l === "stroke()").length, 0);
	assert.equal(chain_reads, 0);
	assert.equal(fps_reads, 0);
});

test("B6 cells return the old face's cells, in order and with priorities",
	() =>
{
	/* 1. a stack of two plugins (one bypassed), a stream and a sink whose
	   graph runs at the same rate; the curve gives the 7.5 ms alignment */
	const chain: t_chain =
	{
		stream: {
			app: "spotify", format: "float32le", rate: 48000, channels: 2,
			volumePct: 80, volumeDb: -3, corked: false, sink: "x", others: [],
		},
		apps: [],
		graph: { rate: 48000, quantum: 1024, defaultQuantum: 512,
			allowedRates: [48000] },
		sink: { name: "x", desc: "x", format: "s32le", rate: 44100,
			latencyMs: 12.345, xruns: 0 },
		ee: stack_of({ plugins: [
			{ id: "1", name: "bass_enhancer", bypass: false },
			{ id: "2", name: "multiband_compressor", bypass: true },
		] }),
	};
	const { tile } = tile_with({
		chain,
		curve: { ...flat_curve(1), delayMs: 7.5 },
		tap: "heard",
		feed: {
			dsp_load: () => ({ load: 0.25, dspMs: 1.5, heard: null }),
			stream_status: () => ({
				track: "", heard: "", tap: "", sink: "", desc: "",
			}),
		},
	});

	/* 2. the cells, as the old faceChain made them */
	assert.deepEqual(tile.cells(golden_stats()), [
		{ h: "<i>quantum</i> 1024<s>≠512</s><i> 12.3ms</i>", p: 1 },
		{ h: "<i>xruns</i> 0", p: 1 },
		{ h: "<i>src</i> F32 48k", p: 2 },
		{ h: "<i>vol</i> -3.0<i> dB</i>", p: 2 },
		{ h: "<i>dsp</i> 25.0<i> %</i>", p: 2 },
		{ h: "<i>align</i> 7.5<i> ms</i>", p: 3 },
		{ h: "<i>sink</i> S32 44.1k", p: 3 },
		{ h: "<i>tap</i> heard", p: 3 },
		{ h: "<i>hud</i> 30<i> fps</i>", p: 3 },
		{ h: "<i>preset</i> Warm", p: 2 },
		{ h: "<i>stack</i> 1/2<i> on</i>", p: 2 },
		{ h: "bass enh", p: 3 },
		{ h: "<i>mb comp off</i>", p: 3 },
	]);
});

test("B7 readout returns the old branch's text for the same state", () =>
{
	/* 1. the same text as the old readout, with no curve */
	const none = tile_with({
		chain: chain_of(stack_of({ plugins: [], preset: null })),
	});

	assert.equal(none.tile.readout(0, 0),
		'Easy Effects "?": empty — measuring the curve…');

	/* 2. the same text as the old readout with a curve, at x = 110 of 200 */
	const curve = flat_curve(0.9);

	curve.h[35] = -2.5;
	const measured = tile_with({ curve, stats: golden_stats() });

	assert.equal(measured.tile.readout(110, 0),
		"Easy Effects at 893Hz: -2.5 dB · coherence 0.90 " +
		"(1 = linear EQ, low = dynamics/saturation) · " +
		"stream alignment 12.0 ms");
});
