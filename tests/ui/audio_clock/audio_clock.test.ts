// Tests of ui/audio_clock, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { RATE, ROWS, TONE_SMOOTH } from "../../../shared/index.ts";
import type { t_from_worker } from "../../../shared/index.ts";
import { golden_encode, golden_read, golden_sha } from "../../golden/golden.ts";
import { concat, mix, pink, silence, sine } from "../../golden/signals.ts";
import { bytes_of, flush, harness_create } from "./clock_harness.ts";
import type { t_harness } from "./clock_harness.ts";

const CHUNK = 4800;
const HOP_BYTES = 4096;

type t_stats_msg = Extract<t_from_worker, { t: "stats" }>;
type t_cols_msg = Extract<t_from_worker, { t: "cols" }>;

/* the audio time of the latest stats message: frames the engine has taken */
function last_stats_frames(h: t_harness): number
{
	const all = h.of("stats") as t_stats_msg[];

	return Math.round(all[all.length - 1].s.t * RATE);
}

/* how many columns the page has been sent */
function col_total(h: t_harness): number
{
	return (h.of("cols") as t_cols_msg[]).reduce((sum, m) => sum + m.n, 0);
}

async function started(): Promise<t_harness>
{
	const h = harness_create();

	h.clock.handle({ t: "start", q: "tap=track" });
	await flush();
	return h;
}

async function feed_chunks(
	h: t_harness, pcm: Float32Array, stream = 0): Promise<void>
{
	for (let from = 0; from < pcm.length; from += CHUNK * 2)
	{
		h.streams[stream].feed(bytes_of(pcm.subarray(from, from + CHUNK * 2)));
		await flush();
		h.advance(100);
	}
}

test(
	"B1 When start arrives, then /pcm?<q> is fetched, the headers "
	+ "become a live status, and the body is cut into whole 8-byte "
	+ "frames",
	async () =>
	{
		const h = harness_create();

		h.clock.handle({ t: "start", q: "tap=apps&only=spotify" });
		await flush();
		assert.deepEqual(h.urls, ["/pcm?tap=apps&only=spotify"]);
		assert.deepEqual(h.of("status"), [{
			t: "status", which: "track", state: "live", tap: "track",
			sink: "sink_a", desc: "Speakers (HD)",
		}]);
		/* 513 frames and 3 bytes arrive as 4099 + 5 bytes: the 3 are carried */
		const part = bytes_of(new Float32Array(513 * 2 + 1));

		h.streams[0].feed(part.slice(0, HOP_BYTES + 3));
		h.streams[0].feed(part.slice(HOP_BYTES + 3, HOP_BYTES + 8));
		await flush();
		h.fire(100);
		assert.equal(last_stats_frames(h), 513);
		/* a partial frame alone gives no frame */
		h.streams[0].feed(part.slice(0, 7));
		await flush();
		h.fire(100);
		assert.equal(last_stats_frames(h), 513);
	});

test(
	"B2 When the stream ends or fails, then status says "
	+ "reconnecting and it retries after 1 s while still wanted, and "
	+ "a newer start replaces the older pump",
	async () =>
	{
		/* 1. the stream ends: reconnecting, one second, a second fetch */
		const h = await started();

		h.streams[0].end();
		await flush();
		assert.equal(h.of("status").length, 3);
		assert.deepEqual(h.of("status")[1],
			{ t: "status", which: "track", state: "reconnecting" });
		assert.deepEqual(h.sleeps, [1000]);
		assert.deepEqual(h.urls, ["/pcm?tap=track", "/pcm?tap=track"]);
		/* 2. the fetch fails twice: still reconnecting, then live again */
		h.fail_next(2);
		h.streams[1].end();
		await flush();
		assert.deepEqual(h.sleeps, [1000, 1000, 1000, 1000]);
		assert.equal(h.urls.length, 5);
		assert.equal(h.streams.length, 3);
		/* 3. a newer start replaces the older pump: the old stream is
		 * ignored */
		h.clock.handle({ t: "start", q: "tap=heard" });
		await flush();
		const before = h.of("status").length;

		h.streams[2].feed(bytes_of(new Float32Array(HOP_BYTES / 4)));
		await flush();
		h.streams[3].feed(bytes_of(new Float32Array(HOP_BYTES / 4)));
		await flush();
		h.fire(100);
		assert.equal(last_stats_frames(h), 512);
		assert.equal(h.of("status").length, before);
		assert.equal(h.urls[h.urls.length - 1], "/pcm?tap=heard");
	});

test(
	"B2 An older pump that connects after a newer start posts no status, "
	+ "and its stream is closed",
	async () =>
	{
		/* 1. the first fetch hangs; a newer start connects first */
		const h = harness_create();

		h.hold_next();
		h.clock.handle({ t: "start", q: "tap=track" });
		await flush();
		h.headers["x-tap"] = "heard";
		h.clock.handle({ t: "start", q: "tap=heard" });
		await flush();
		assert.deepEqual(h.of("status").map((m) => "tap" in m && m.tap),
			["heard"]);
		/* 2. the old fetch answers last: nothing posted, its body closed */
		h.release();
		await flush();
		assert.deepEqual(h.of("status").map((m) => "tap" in m && m.tap),
			["heard"]);
		assert.equal(h.streams[1].cancelled(), true);
	});

test(
	"B3 When PCM arrives, then the engine gets it unless pause is "
	+ "on; gain sets the volume compensation; reset resets the engine",
	async () =>
	{
		const h = await started();
		const tone = sine(1000, -20, 1.5);

		/* 1. pause: the chunk is dropped; unpaused it counts */
		h.clock.handle({ t: "pause", on: true });
		h.streams[0].feed(bytes_of(tone.subarray(0, CHUNK * 2)));
		await flush();
		h.fire(100);
		assert.equal(last_stats_frames(h), 0);
		h.clock.handle({ t: "pause", on: false });
		h.streams[0].feed(bytes_of(tone.subarray(0, CHUNK * 2)));
		await flush();
		h.fire(100);
		assert.equal(last_stats_frames(h), CHUNK);
		/* 2. gain: the stats carry the compensation */
		h.clock.handle({ t: "gain", db: 6 });
		h.fire(100);
		const stats = h.of("stats") as t_stats_msg[];

		assert.equal(stats[stats.length - 1].s.gain, 6);
		/* 3. reset: a loudness that was measured starts over */
		await feed_chunks(h, tone.subarray(CHUNK * 2));
		h.fire(100);
		const loud = h.of("stats") as t_stats_msg[];

		assert.ok(Number.isFinite(loud[loud.length - 1].s.I));
		h.clock.handle({ t: "reset" });
		h.fire(100);
		const after = h.of("stats") as t_stats_msg[];

		assert.equal(after[after.length - 1].s.I, -Infinity);
	});

test(
	"B4 When the engine has columns, then cols is posted "
	+ "transferred with first_hop, radar and odf with it, stats and "
	+ "lane every 100 ms, tempo every 500 ms",
	async () =>
	{
		const h = await started();

		h.streams[0].feed(bytes_of(pink(0.1, 0.1)));
		await flush();
		/* nothing is posted before a tick */
		const quiet = h.posts.length;

		h.fire(16);
		const tags = h.posts.slice(quiet).map((p) => p.msg.t);

		assert.deepEqual(tags, ["cols", "radar", "odf"]);
		const cols = h.posts[quiet];
		const msg = cols.msg as t_cols_msg;

		assert.equal(cols.transfer.length, 3);
		assert.equal(msg.n, 9);
		assert.equal(msg.first_hop, 0);
		assert.equal(msg.db.length, msg.n * (msg.dx.length / msg.n));
		/* a second tick with no news posts nothing */
		h.fire(16);
		assert.equal(h.posts.length, quiet + 3);
		/* 100 ms: stats and lane; 500 ms: tempo */
		h.fire(100);
		assert.equal(h.of("stats").length, 1);
		assert.equal(h.of("lane").length, 1);
		assert.equal(h.of("tempo").length, 0);
		h.fire(500);
		assert.equal(h.of("tempo").length, 1);
		/* the timers have these periods and no others */
		assert.deepEqual(h.timers.map((t) => t.ms), [16, 100, 500]);
		/* the next columns carry the next hop index */
		h.streams[0].feed(bytes_of(pink(0.1, 0.1)));
		await flush();
		h.fire(16);
		const cols2 = h.of("cols") as t_cols_msg[];

		assert.equal(cols2[1].first_hop, 9);
	});

test(
	"B5 When heard is on, then a second stream feeds a "
	+ "spectrum-less engine and a transfer estimator and ee is "
	+ "posted; when off, status heard is off and the second pump "
	+ "stops",
	async () =>
	{
		const h = await started();

		/* 1. on: the second stream opens, the heard readings appear */
		h.clock.handle({ t: "heard", on: true });
		await flush();
		assert.equal(h.urls[1], "/pcm?tap=heard");
		assert.deepEqual(h.of("status")[1], {
			t: "status", which: "heard", state: "live", tap: "track",
			sink: "sink_a", desc: "Speakers (HD)",
		});
		const tone = pink(3, 0.1, 5);

		for (let from = 0; from < tone.length; from += CHUNK * 2)
		{
			const piece = bytes_of(tone.subarray(from, from + CHUNK * 2));

			h.streams[0].feed(piece);
			h.streams[1].feed(piece);
			await flush();
			h.advance(100);
		}
		h.fire(100);
		const stats = h.of("stats") as t_stats_msg[];

		assert.ok(stats[stats.length - 1].x.heard);
		/* 2. the estimate: same signal on both streams, no delay, no loss */
		const ee = h.of("ee");

		assert.ok(ee.length > 0);
		const last = ee[ee.length - 1] as Extract<t_from_worker, { t: "ee" }>;

		assert.ok(last.h.length > 0);
		assert.ok(Math.abs(last.delayMs) < 1);
		/* 3. off: status off, the stream is dropped, no more heard readings */
		h.clock.handle({ t: "heard", on: false });
		assert.deepEqual(h.of("status").pop(),
			{ t: "status", which: "heard", state: "off" });
		const ees = h.of("ee").length;

		h.streams[1].feed(bytes_of(tone.subarray(0, CHUNK * 2)));
		await flush();
		h.advance(1000);
		assert.equal(h.of("ee").length, ees);
		const s2 = h.of("stats") as t_stats_msg[];

		assert.equal(s2[s2.length - 1].x.heard, null);
	});

test(
	"B6 When the engine is silent and stats, radar and tempo equal "
	+ "what was posted last, then nothing is posted and no timer is "
	+ "armed; the first sound re-arms them within one chunk",
	async () =>
	{
		const h = await started();

		/* 1. sound, then silence until it is silent for good */
		await feed_chunks(h, sine(1000, -20, 0.5));
		assert.equal(h.armed(), 3);
		await feed_chunks(h, silence(4));
		assert.equal(h.armed(), 0);
		/* 2. idle: more silence posts nothing and arms nothing */
		const posted = h.posts.length;
		const hops = col_total(h);

		await feed_chunks(h, silence(2));
		h.advance(3000);
		assert.equal(h.posts.length, posted);
		assert.equal(h.armed(), 0);
		/* the blank columns were never posted: the picture holds */
		assert.equal(col_total(h), hops);
		assert.ok(hops < 200);
		/* 3. one hop of sound: the timers are back before anything else */
		h.streams[0].feed(bytes_of(sine(1000, -20, 0.2).subarray(0, 1024)));
		await flush();
		assert.equal(h.armed(), 3);
		h.advance(100);
		const cols = h.of("cols") as t_cols_msg[];
		const fresh = cols[cols.length - 1];

		/* the gap is visible to the page: the new columns start well after the
		 * ones it has, and only the new hop is in them */
		assert.equal(fresh.n, 1);
		assert.ok(fresh.first_hop >= 600);
	});

test(
	"B6 When a message from the page arrives while idle, then the "
	+ "timers answer it and go quiet again",
	async () =>
	{
		const h = await started();

		await feed_chunks(h, silence(5));
		assert.equal(h.armed(), 0);
		const posted = h.posts.length;

		h.clock.handle({ t: "gain", db: 3 });
		assert.equal(h.armed(), 3);
		h.advance(2000);
		/* the new gain reached the page, then it was quiet again */
		const stats = h.of("stats") as t_stats_msg[];

		assert.equal(stats[stats.length - 1].s.gain, 3);
		assert.ok(h.posts.length > posted);
		assert.equal(h.armed(), 0);
	});

/* the schedule of tests/golden/engine_run.ts: one 100 ms chunk, then the
 * 16 ms, 100 ms (and every 10th chunk 500 ms) outputs of that chunk */
async function run_golden_schedule(
	name: string, pcm: Float32Array,
	controls: { at_chunk: number; kind: "gain" | "reset"; db?: number }[])
	: Promise<void>
{
	/* 1. the clock and what the page has received so far */
	const h = await started();
	const want = golden_read(`engine_${name}`) as Record<string, unknown>;
	const digest: unknown[] = [];
	const radar: unknown[] = [];
	const odf: number[] = [];
	const lanes: unknown[] = [];
	const checkpoints: unknown[] = [];
	const chunks = Math.ceil(pcm.length / 2 / CHUNK);
	let seen = 0;

	/* 2. one chunk at a time, then the ticks of that chunk, then what was
	 * posted since */
	for (let c = 0; c < chunks; c++)
	{
		for (const ctl of controls.filter((x) => x.at_chunk === c))
		{
			if (ctl.kind === "gain")
				h.clock.handle({ t: "gain", db: ctl.db ?? 0 });
			else
				h.clock.handle({ t: "reset" });
		}
		h.streams[0].feed(bytes_of(pcm.subarray(c * CHUNK * 2,
			(c + 1) * CHUNK * 2)));
		await flush();
		h.fire(16);
		h.fire(100);
		if ((c + 1) % 10 === 0)
			h.fire(500);
		for (const p of h.posts.slice(seen))
		{
			const m = p.msg;

			if (m.t === "cols")
				digest.push({
					n: m.n,
					db: golden_sha(m.db),
					dx: golden_sha(m.dx),
					dy: golden_sha(m.dy),
				});
			if (m.t === "radar")
				radar.push({ x: golden_sha(m.x), y: golden_sha(m.y),
					lev: golden_sha(m.lev) });
			if (m.t === "odf")
				odf.push(...m.v);
			if (m.t === "lane")
				lanes.push(...m.v);
			if (m.t === "stats")
				checkpoints.push({ stats: m.s, lt: golden_sha(m.lt) });
			if (m.t === "tempo")
			{
				const { t: _t, ...tempo } = m;

				checkpoints.push({ tempo });
			}
		}
		seen = h.posts.length;
	}
	/* 3. the engine goldens pin the same values per chunk */
	assert.deepEqual(digest, want.cols_digest);
	assert.deepEqual(radar, (want.radar_digest as unknown[]).filter(
		(_r, i) => i < radar.length));
	assert.deepEqual(odf, JSON.parse(golden_encode(want.odf)));
	assert.deepEqual(JSON.parse(golden_encode(lanes)), want.lanes);
	const got = JSON.parse(golden_encode(checkpoints)) as
		Record<string, unknown>[];
	const pinned = want.checkpoints as { stats: unknown; tempo: unknown }[];
	const stats = got.filter((x) => x.stats).filter((_x, i) => i % 10 === 9);
	const tempo = got.filter((x) => x.tempo);

	assert.deepEqual(stats.map((x) => x.stats), pinned.map((x) => x.stats));
	assert.deepEqual(tempo.map((x) => x.tempo), pinned.map((x) => x.tempo));
}

test(
	"B7 The posted values equal the old worker's for the same "
	+ "chunks: pink noise on the golden schedule",
	async () =>
	{
		await run_golden_schedule("pink_noise", pink(5, 0.1), []);
	});

test(
	"B7 The posted values equal the old worker's for the same "
	+ "chunks: gain then reset",
	async () =>
	{
		await run_golden_schedule("gain_then_reset", pink(6, 0.1, 21), [
			{ at_chunk: 20, kind: "gain", db: 6 },
			{ at_chunk: 40, kind: "reset" },
		]);
	});

test(
	"B7 The posted values equal the old worker's for the same "
	+ "chunks: a tone after a gap",
	async () =>
	{
		/* silence_then_sine: the old worker posted the blank columns of the
		 * silent seconds; the digests of the sound after them still match */
		const h = await started();
		const want = golden_read("engine_silence_then_sine") as
			{ cols_digest: { n: number; db: string }[]; hops: number };
		const pcm = concat(silence(2), sine(1000, -20, 1.5));

		await feed_chunks(h, pcm);
		const got = (h.of("cols") as t_cols_msg[]).map((m) => golden_sha(m.db));
		const old = want.cols_digest.map((d) => d.db);

		assert.ok(got.length > 0);
		assert.ok(got.length < old.length);
		/* the same engine, so the last chunks are the same bytes */
		assert.equal(got[got.length - 1], old[old.length - 1]);
	});

test(
	"B8 When smooth arrives, then the engine takes that row of TONE_SMOOTH; "
	+ "a name not there is the first row",
	async () =>
	{
		/* 1. clocks on the same sound, a 100 Hz tone over pink that plays
		 * 2 s of 4: one not told, the others told a name */
		const sig = mix(pink(4, 0.005, 3), concat(sine(100, -10, 2),
			silence(2)));
		const row = Math.floor((ROWS * Math.log(100 / 20)) / Math.log(1000));
		const lt_after = async (name: string | null): Promise<number> =>
		{
			const h = await started();

			if (name !== null)
				h.clock.handle({ t: "smooth", name });
			await feed_chunks(h, sig);
			h.fire(100);
			const all = h.of("stats") as t_stats_msg[];

			return all[all.length - 1].lt[row];
		};
		const plain = await lt_after(null);

		/* 2. fast has let go of the tone (the engine's own default holds
		 * it); off has let go of it all; nonsense is the first row */
		const fast = await lt_after("fast");

		assert.ok(plain - fast > 5);
		assert.ok(fast - await lt_after("off") > 5);
		assert.equal(await lt_after("nonsense"), await lt_after(
			TONE_SMOOTH[0][0]));
	});

/* the hop of the loudest column of the row nearest `hz` (the first, if it
 * holds) */
function loudest_hop(h: t_harness, hz: number): number
{
	const row = Math.floor((ROWS * Math.log(hz / 20)) / Math.log(1000));
	let best = -Infinity;
	let at = -1;

	for (const m of h.of("cols") as t_cols_msg[])
		for (let i = 0; i < m.n; i++)
			if (m.db[i * ROWS + row] > best)
			{
				best = m.db[i * ROWS + row];
				at = m.first_hop + i;
			}
	return at;
}

test(
	"B9 When align arrives on, then the spectrogram's mids and highs show a "
	+ "click about 90 ms later and its lows do not move; off is the default",
	async () =>
	{
		/* 1. a 1 ms click after 1 s of silence, with align not told, on and
		 * off: the loudest hop of a low, a mid and a high row */
		const sig = concat(silence(1), new Float32Array(96).fill(0.9),
			silence(1));
		const hops_of = async (on: boolean | null): Promise<number[]> =>
		{
			const h = await started();

			if (on !== null)
				h.clock.handle({ t: "align", on });
			await feed_chunks(h, sig);
			return [100, 1000, 10000].map((hz) => loudest_hop(h, hz));
		};
		const plain = await hops_of(null);
		const on = await hops_of(true);

		/* 2. the lows stay, mids and highs wait 7..10 hops of 10.7 ms */
		assert.equal(on[0], plain[0]);
		for (const k of [1, 2])
		{
			assert.ok(on[k] - plain[k] >= 7, `${on[k]} vs ${plain[k]}`);
			assert.ok(on[k] - plain[k] <= 10, `${on[k]} vs ${plain[k]}`);
		}
		/* 3. off is the default again */
		assert.deepEqual(await hops_of(false), plain);
	});
