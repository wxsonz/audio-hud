// Tests of ui/feed, one per behaviour of its CONTRACT.md (PROOF-2).
// Messages are built by hand; the clock and every callback are fakes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BAL, RADAR_BANDS, ROWS } from "../../../shared/index.ts";
import type
{
	t_cols, t_from_worker, t_lane, t_stats,
} from "../../../shared/index.ts";
import { lib_ease } from "../../../lib/index.ts";
import { feed_create } from "../../../ui/feed/index.ts";

type t_rig =
{
	feed: ReturnType<typeof feed_create>;
	now: { ms: number };
	marks: string[][];
	cols: t_cols[];
	lanes: t_lane[][];
	stats: t_stats[];
};

function rig_create(): t_rig
{
	/* 1. the fake clock and the recorded callbacks */
	const now = { ms: 10000 };
	const marks: string[][] = [];
	const cols: t_cols[] = [];
	const lanes: t_lane[][] = [];
	const stats: t_stats[] = [];

	/* 2. the feed under test */
	const feed = feed_create({
		now_ms: () => now.ms,
		mark: (ids) => marks.push(ids),
		on_cols: (c) => cols.push(c),
		on_lane: (l) => lanes.push(l),
		on_stats: (s) => stats.push(s),
	});

	return { feed, now, marks, cols, lanes, stats };
}

/* a stats snapshot: only the fields the feed reads are filled in */
function stats_make(over: Partial<t_stats>): t_stats
{
	const base = {
		bal: BAL.map(() => 0), slope: 0, centroid: 0, rolloff: 0, cutoff: 0,
		side: 0, neck: null,
	};

	return { ...base, ...over } as unknown as t_stats;
}

function stats_msg(s: t_stats, lt_db: number): t_from_worker
{
	return {
		t: "stats",
		s,
		lt: new Float32Array(ROWS).fill(lt_db),
		x: { load: 0.25, dspMs: 1.5, heard: null },
	};
}

function lane_point(m: number, s: number, p: number): t_lane
{
	return { m, s, p, lo: 0, mid: 0, hi: 0 };
}

function tempo_msg(since_beat: number): t_from_worker
{
	return {
		t: "tempo", votes: new Float32Array(4), locked: 128, raw: 128,
		conf: 1, challenger: 0, challengeN: 0, period: 0.47,
		sinceBeat: since_beat,
	};
}

test("B1 When stats arrives, then stats() is the new snapshot, "
	+ "long_term_db() the new lt, dsp_load() its load, on_stats is "
	+ "called once, and the stats canvases are marked", () =>
{
	const r = rig_create();
	const s = stats_make({ level: -20 });

	assert.equal(r.feed.stats(), null);
	r.feed.on_message(stats_msg(s, -42));
	assert.equal(r.feed.stats(), s);
	assert.equal(r.feed.long_term_db()[0], -42);
	assert.equal(r.feed.long_term_db()[ROWS - 1], -42);
	assert.deepEqual(
		r.feed.dsp_load(), { load: 0.25, dspMs: 1.5, heard: null });
	assert.deepEqual(r.stats, [s]);
	assert.deepEqual(r.marks, [[
		"loud", "rhythm", "tone", "bal", "stereo", "harm", "func", "scale",
		"neck", "track",
	]]);
});

test("B2 When radar arrives, then radar() has the three arrays and "
	+ "radar and stereo are marked; odf marks rhythm; tempo sets the "
	+ "tempo and marks rhythm and neck; ee marks chain", () =>
{
	const r = rig_create();
	const x = new Float32Array(RADAR_BANDS).fill(0.5);
	const y = new Float32Array(RADAR_BANDS).fill(-0.25);
	const lev = new Float32Array(RADAR_BANDS).fill(-30);

	r.feed.on_message({ t: "radar", x, y, lev });
	assert.deepEqual(r.feed.radar().x, x);
	assert.deepEqual(r.feed.radar().y, y);
	assert.deepEqual(r.feed.radar().lev, lev);
	assert.deepEqual(r.marks.pop(), ["radar", "stereo"]);

	r.feed.on_message({ t: "odf", v: new Float32Array([1, 2, 3]) });
	assert.equal(r.feed.odf().count, 3);
	assert.deepEqual(r.marks.pop(), ["rhythm"]);

	const tempo = tempo_msg(0.1);

	r.feed.on_message(tempo);
	assert.equal(r.feed.tempo()?.locked, 128);
	assert.ok(Number.isFinite(r.feed.beat_wall_ms()));
	assert.deepEqual(r.marks.pop(), ["rhythm", "neck"]);

	r.feed.on_message({
		t: "ee", h: new Float32Array(2), coh: new Float32Array(2),
		delayMs: 12,
	});
	assert.equal(r.feed.ee_curve()?.delayMs, 12);
	assert.deepEqual(r.marks.pop(), ["chain"]);

	r.feed.clear_ee();
	assert.equal(r.feed.ee_curve(), null);
});

test("B3 beat_wall_ms = now - sinceBeat * 1000 + offset, or NaN; "
	+ "bar_wall_ms and bar_ms come from stats.neck the same way", () =>
{
	const r = rig_create();

	assert.ok(Number.isNaN(r.feed.beat_wall_ms()));
	assert.ok(Number.isNaN(r.feed.bar_wall_ms()));
	assert.ok(Number.isNaN(r.feed.bar_ms()));

	r.feed.on_message(tempo_msg(0.25));
	assert.equal(r.feed.beat_wall_ms(), 10000 - 250);
	r.feed.on_message(tempo_msg(NaN));
	assert.ok(Number.isNaN(r.feed.beat_wall_ms()));

	r.feed.set_offset_ms(40);
	r.feed.on_message(tempo_msg(0.25));
	assert.equal(r.feed.beat_wall_ms(), 10000 - 250 + 40);

	const neck = { sinceBar: 0.5, barS: 1.875 };

	r.feed.on_message(stats_msg(stats_make({ neck } as Partial<t_stats>), 0));
	assert.equal(r.feed.bar_wall_ms(), 10000 - 500 + 40);
	assert.equal(r.feed.bar_ms(), 1875);

	/* a new offset moves the clocks already stored */
	r.feed.set_offset_ms(100);
	assert.equal(r.feed.beat_wall_ms(), 10000 - 250 + 100);
	assert.equal(r.feed.bar_wall_ms(), 10000 - 500 + 100);
});

test("B4 When glide_step is called, then each display value moves by "
	+ "ease(dt, tau) of the gap and a flag is true only while a step "
	+ "exceeds its epsilon", () =>
{
	const r = rig_create();
	const dt = 1 / 60;
	const k_slow = lib_ease(dt, 0.07);
	const k_radar = lib_ease(dt, 0.02);

	/* before stats: only the long-term spectrum and the radar move */
	r.feed.on_message(stats_msg(stats_make({}), -60));
	r.feed.on_message({
		t: "radar", x: new Float32Array(RADAR_BANDS).fill(1),
		y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS).fill(-30),
	});

	/* only a silent (<= -200) or NaN display jumps; the rest eases */
	let flags = r.feed.glide_step(dt);

	assert.equal(r.feed.long_term_display()[0], -60);
	assert.ok(Math.abs(
		r.feed.radar_display().lev[0] - (-120 + 90 * k_radar)) < 1e-4);
	assert.equal(r.feed.tone_display().slope, 0);
	assert.ok(Math.abs(r.feed.radar_display().x[0] - k_radar) < 1e-6);
	assert.deepEqual(flags, { tone: true, bal: false, stereo: true });

	/* a gap between two real values closes by the ease fraction */
	r.feed.on_message({
		t: "radar", x: new Float32Array(RADAR_BANDS).fill(0),
		y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS).fill(-30),
	});
	r.feed.on_message(stats_msg(
		stats_make({ bal: BAL.map(() => 1) }), -40));
	flags = r.feed.glide_step(dt);
	assert.ok(Math.abs(
		r.feed.radar_display().x[0] - k_radar * (1 - k_radar)) < 1e-6);
	assert.ok(
		Math.abs(r.feed.long_term_display()[0] - (-60 + 20 * k_slow)) < 1e-4);
	assert.ok(Math.abs(r.feed.balance_display()[0] - k_slow) < 1e-6);
	assert.deepEqual(flags, { tone: true, bal: true, stereo: true });

	/* repeated steps settle: every flag goes false */
	for (let i = 0; i < 2000; i++)
		flags = r.feed.glide_step(dt);
	assert.deepEqual(flags, { tone: false, bal: false, stereo: false });
});

test("B4 a silent track (NaN slope and cutoff) settles: no group moves",
() =>
{
	const r = rig_create();
	const quiet = stats_make({ slope: NaN, cutoff: NaN });
	let flags = { tone: true, bal: true, stereo: true };

	r.feed.on_message(stats_msg(quiet, -300));
	for (let i = 0; i < 2000; i++)
		flags = r.feed.glide_step(1 / 60);
	assert.deepEqual(flags, { tone: false, bal: false, stereo: false });
});

test("B5 When cols or lane arrives, then the callback gets it "
	+ "unchanged and the feed keeps no copy of the columns", () =>
{
	const r = rig_create();
	const cols: t_from_worker =
	{
		t: "cols", n: 1, first_hop: 0, db: new Float32Array(ROWS),
		dx: new Int8Array(ROWS), dy: new Int8Array(ROWS),
	};
	const points = [lane_point(-20, -25, -18)];

	r.feed.on_message(cols);
	assert.equal(r.cols.length, 1);
	assert.equal(r.cols[0], cols);
	assert.deepEqual(r.marks.pop(), []);

	r.feed.on_message({ t: "lane", v: points });
	assert.equal(r.lanes.length, 1);
	assert.equal(r.lanes[0], points);
	assert.equal(r.feed.loudness_history().count, 1);
});

test("B6 loudness_history() is a 200-entry ring of M, S, peak per "
	+ "lane point and odf() a 1024-entry ring; the newest is at "
	+ "(count - 1) % length", () =>
{
	const r = rig_create();
	const hist = r.feed.loudness_history();
	const odf = r.feed.odf();

	assert.equal(hist.m.length, 200);
	assert.equal(hist.s.length, 200);
	assert.equal(hist.p.length, 200);
	assert.equal(odf.values.length, 1024);

	const points: t_lane[] = [];

	for (let i = 0; i < 250; i++)
		points.push(lane_point(-i, -i - 1, -i - 2));
	r.feed.on_message({ t: "lane", v: points });
	assert.equal(hist.count, 250);

	const at = (hist.count - 1) % 200;

	assert.equal(hist.m[at], -249);
	assert.equal(hist.s[at], -250);
	assert.equal(hist.p[at], -251);
	/* point 200 overwrote slot 0 */
	assert.equal(hist.m[0], -200);

	const values = new Float32Array(1030);

	for (let i = 0; i < values.length; i++)
		values[i] = i;
	r.feed.on_message({ t: "odf", v: values });
	assert.equal(odf.count, 1030);
	assert.equal(odf.values[(odf.count - 1) % 1024], 1029);
	assert.equal(odf.values[0], 1024);
});

test("B7 When status arrives, then stream_status() reflects it", () =>
{
	const r = rig_create();

	assert.equal(r.feed.stream_status().track, "connecting…");
	assert.equal(r.feed.stream_status().heard, "off");

	r.feed.on_message({
		t: "status", which: "track", state: "live", tap: "apps",
		sink: "speakers", desc: "Spotify",
	});
	assert.deepEqual(r.feed.stream_status(), {
		track: "live", heard: "off", tap: "apps", sink: "speakers",
		desc: "Spotify",
	});

	r.feed.on_message({ t: "status", which: "heard", state: "live" });
	assert.equal(r.feed.stream_status().heard, "live");
	assert.equal(r.feed.stream_status().track, "live");

	/* a drop keeps the last tap, sink and description for the text */
	r.feed.on_message({ t: "status", which: "track", state: "reconnecting" });
	assert.equal(r.feed.stream_status().track, "reconnecting");
	assert.equal(r.feed.stream_status().tap, "apps");
	assert.equal(r.feed.stream_status().desc, "Spotify");
});

test("B8 When set_tone_glide(false) is called, then the long-term spectrum, "
	+ "the balance and the tone numbers jump to their targets; the radar "
	+ "still glides", () =>
{
	const r = rig_create();
	const dt = 1 / 60;

	/* 1. a first snapshot, settled */
	r.feed.on_message(stats_msg(stats_make({}), -60));
	for (let i = 0; i < 2000; i++)
		r.feed.glide_step(dt);
	/* 2. raw: one step lands on the new values, the next has nothing to do */
	r.feed.set_tone_glide(false);
	r.feed.on_message(stats_msg(stats_make(
		{ bal: BAL.map(() => 4), slope: -2, centroid: 900 }), -40));
	r.feed.on_message({
		t: "radar", x: new Float32Array(RADAR_BANDS).fill(1),
		y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS).fill(-120),
	});
	let flags = r.feed.glide_step(dt);

	assert.equal(r.feed.long_term_display()[0], -40);
	assert.equal(r.feed.balance_display()[0], 4);
	assert.equal(r.feed.tone_display().slope, -2);
	assert.equal(r.feed.tone_display().centroid, 900);
	assert.ok(r.feed.radar_display().x[0] < 1);
	flags = r.feed.glide_step(dt);
	assert.equal(flags.tone, false);
	assert.equal(flags.bal, false);
	/* 3. gliding again: a gap closes by the ease fraction */
	r.feed.set_tone_glide(true);
	r.feed.on_message(stats_msg(stats_make({}), -60));
	r.feed.glide_step(dt);
	assert.ok(r.feed.long_term_display()[0] > -60);
});
