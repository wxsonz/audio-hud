// Tests of dsp/engine, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import
{
	DR_BLOCKS_MAX, LOUD_VALUES_MAX,
	engine_create, engine_is_silent, engine_loudness_range, engine_push,
	engine_long_term_db, engine_radar, engine_reset, engine_set_gain_db,
	engine_set_smooth, engine_snapshot, engine_take_cols, engine_tempo_view,
	SMOOTH_DEFAULT,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import { HOP, ROWS } from "../../../shared/index.ts";
import { golden_sha } from "../../golden/golden.ts";
import
{
	concat, drums, feed, mix, pink, silence, sine, tones,
} from "../../support/signals.ts";
import type { t_drum } from "../../support/signals.ts";

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want}`);
}

/* a loudness-only engine that has heard `sig` */
function loud(sig: Float32Array): t_engine
{
	const e = engine_create({ spectral: false });

	feed((p) => engine_push(e, p), sig);
	return e;
}

/* a 1 kHz sine, level in dBFS, seconds long */
function k1(dbfs: number, seconds: number): Float32Array
{
	return sine(1000, dbfs, seconds);
}

/* `hops` hops of pink noise: every hop makes one column */
function noise_hops(hops: number): Float32Array
{
	return pink((hops * HOP) / 48000, 0.1, 5);
}

test(
	"B1 When the 11 scenarios of tests/golden/engine.test.ts are run, " +
	"then every per-chunk output equals the golden byte for byte", () =>
{
	/* the goldens run against dsp/engine through subject_engine.ts */
	const file = `${import.meta.dirname}/../../golden/engine.test.ts`;
	const env = { ...process.env };

	delete env.NODE_TEST_CONTEXT;
	const run = spawnSync(process.execPath, [file], { encoding: "utf8", env });
	const text = `${run.stdout}${run.stderr}`;

	assert.equal(run.status, 0, text.slice(-2000));
	assert.match(text, /pass 11\n/);
	assert.match(text, /fail 0\n/);
});

test(
	"B2 When EBU Tech 3341 cases 1-5 and Tech 3342 cases 1-4 are fed, " +
	"then M, S, I and LRA are within the tolerances of the old unit tests",
	() =>
{
	/* 1. Tech 3341 cases 1 and 2: steady sines read M = S = I */
	for (const level of [-23, -33])
	{
		const s = engine_snapshot(loud(k1(level, 20)));

		near(s.M, level, 0.1, `M at ${level}`);
		near(s.S, level, 0.1, `S at ${level}`);
		near(s.I, level, 0.1, `I at ${level}`);
	}
	/* 2. cases 3-5: the relative and absolute gates */
	const gate = (sig: Float32Array): number => engine_snapshot(loud(sig)).I;

	near(gate(concat(k1(-36, 10), k1(-23, 60), k1(-36, 10))), -23, 0.1,
		"case 3");
	near(gate(concat(
		k1(-72, 10), k1(-36, 10), k1(-23, 60), k1(-36, 10), k1(-72, 10))),
		-23, 0.1, "case 4");
	near(gate(concat(k1(-26, 20), k1(-20, 20.1), k1(-26, 20))), -23, 0.1,
		"case 5");
	/* 3. Tech 3342 cases 1-4: loudness range */
	const lra = (sig: Float32Array): number =>
		engine_loudness_range(loud(sig))[0];

	near(lra(concat(k1(-20, 20), k1(-30, 20))), 10, 1, "LRA case 1");
	near(lra(concat(k1(-20, 20), k1(-15, 20))), 5, 1, "LRA case 2");
	near(lra(concat(k1(-40, 20), k1(-20, 20))), 20, 1, "LRA case 3");
	near(lra(concat(
		k1(-50, 20), k1(-35, 20), k1(-20, 20), k1(-35, 20), k1(-50, 20))),
		15, 1, "LRA case 4");
});

test(
	"B3 When a spectral engine is silent for more than 1 s, then " +
	"engine_is_silent is true, columns read -300 dB, and no FFT runs", () =>
{
	/* 1. a tone, then 0.5 s of silence: the gate is still open */
	const e = engine_create({ spectral: true });
	const push = (p: Float32Array): void => engine_push(e, p);

	feed(push, sine(1000, -20, 1));
	feed(push, silence(0.5));
	assert.equal(engine_is_silent(e), false);
	/* 2. 1.2 s of silence in all: the gate has closed */
	feed(push, silence(0.7));
	assert.equal(engine_is_silent(e), true);
	/* 3. the last column is empty */
	const cols = engine_take_cols(e);

	assert.ok(cols);
	const last = cols.db.subarray((cols.n - 1) * ROWS);

	assert.ok(last.every((v) => v === -300), "last column is -300 dB");
	assert.ok(cols.dx.subarray((cols.n - 1) * ROWS).every((v) => v === 0));
	/* 4. more silence does not touch the spectra: the FFT state is as it was */
	const before = e.ffts.map((f) => Float64Array.from(f.pSum));
	const re_before = e.ffts.map((f) => Float64Array.from(f.re));

	feed(push, silence(0.5));
	assert.deepEqual(e.ffts.map((f) => f.pSum), before);
	assert.deepEqual(e.ffts.map((f) => f.re), re_before);
	/* 5. a tone wakes it */
	feed(push, sine(1000, -20, 0.2));
	assert.equal(engine_is_silent(e), false);
});

test(
	"B4 When engine_take_cols is called, then first_hop is the engine hop " +
	"index of the first column returned, and a jump means columns were " +
	"dropped or skipped", () =>
{
	/* 1. three takes in a row: the first hop follows the hops taken */
	const e = engine_create({ spectral: true });
	const pcm = noise_hops(600);
	const hops = (from: number, to: number): Float32Array =>
		pcm.subarray(from * HOP * 2, to * HOP * 2);

	engine_push(e, hops(0, 10));
	const a = engine_take_cols(e);

	engine_push(e, hops(10, 25));
	const b = engine_take_cols(e);

	assert.ok(a && b);
	assert.equal(a.first_hop, 0);
	assert.equal(a.n, 10);
	assert.equal(b.first_hop, 10);
	assert.equal(b.n, 15);
	/* 2. nothing to take: null */
	assert.equal(engine_take_cols(e), null);
	/* 3. 600 hops not drained: the oldest 256 were dropped, so the first
	 * column left is hop 25 + 256 */
	engine_push(e, hops(25, 600));
	const c = engine_take_cols(e);

	assert.ok(c);
	assert.equal(c.first_hop + c.n, 600);
	assert.ok(c.first_hop > 25, "a jump: columns were dropped");
});

test(
	"B5 When engine_reset is called, then I, LRA, maxima, DR, key, tempo " +
	"votes and chord history start over, and the spectral state (columns, " +
	"radar) does not", () =>
{
	/* 1. a track that sets all of them */
	const hats: t_drum[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(
		(p) => [p, "hat"]);
	const kit: t_drum[] = [
		[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"],
		[1, "snare"], [3, "snare"], ...hats,
	];
	const c = [261.63, 329.63, 392.0];
	const e = engine_create({ spectral: true });

	const song = mix(drums(128, 40, kit), tones(c, 40, 0.05));

	feed((p) => engine_push(e, p), song);
	const was = engine_snapshot(e);

	assert.ok(Number.isFinite(was.I) && Number.isFinite(was.Mmax));
	assert.ok(Number.isFinite(was.bpm) && was.key !== "");
	assert.ok(was.chords.length > 0);
	assert.ok(Number.isFinite(was.DR));
	/* 2. the spectral state before the reset */
	const radar = engine_radar(e);
	const cols_before = e.colN;

	engine_reset(e);
	/* 3. the track scope starts over */
	const s = engine_snapshot(e);

	assert.equal(s.I, -Infinity);
	assert.equal(s.Mmax, -Infinity);
	assert.equal(s.Smax, -Infinity);
	assert.ok(Number.isNaN(s.LRA));
	assert.ok(Number.isNaN(s.DR));
	assert.equal(s.TPmax, engine_snapshot(engine_create({})).TPmax);
	assert.equal(s.key, "");
	assert.deepEqual(s.chords, []);
	assert.equal(s.prog, null);
	assert.ok(Number.isNaN(s.bpm));
	assert.ok(engine_tempo_view(e).votes.every((v) => v === 0));
	/* 4. columns and radar are untouched */
	assert.equal(e.colN, cols_before);
	assert.ok(cols_before > 0);
	assert.deepEqual(engine_radar(e), radar);
});

test(
	"B6 When engine_set_gain_db moves by more than 0.5 dB, then peaks and " +
	"overs restart (the old rule)", () =>
{
	/* 1. volume already raised, old +9.5 dB comp still applied: fake overs */
	const e = engine_create({ spectral: false });
	const push = (p: Float32Array): void => engine_push(e, p);

	engine_set_gain_db(e, 9.5);
	feed(push, k1(-3, 2));
	const raised = engine_snapshot(e);

	assert.ok(raised.overs > 0);
	assert.ok(raised.TPmax > 0);
	/* 2. a step of 0.3 dB is within the rule: nothing restarts */
	engine_set_gain_db(e, 9.8);
	const small = engine_snapshot(e);

	assert.equal(small.overs, raised.overs);
	assert.equal(small.TPmax, raised.TPmax);
	assert.equal(small.gain, 9.8);
	/* 3. a step of 9.8 dB restarts: overs 0, the true peak is the real one */
	engine_set_gain_db(e, 0);
	assert.equal(engine_snapshot(e).overs, 0);
	feed(push, k1(-3, 2));
	const s = engine_snapshot(e);

	assert.equal(s.overs, 0);
	near(s.TPmax, -3, 0.1, "TP max after the gain change");
});

test(
	"B7 When nobody drains columns for 512 hops, then the oldest half is " +
	"dropped, not the newest", () =>
{
	/* 1. one engine drained every hop, one never drained */
	const pcm = noise_hops(600);
	const drained = engine_create({ spectral: true });
	const idle = engine_create({ spectral: true });
	const all: Float32Array[] = [];

	for (let h = 0; h < 600; h++)
	{
		engine_push(drained, pcm.subarray(h * HOP * 2, (h + 1) * HOP * 2));
		const c = engine_take_cols(drained);

		assert.ok(c);
		all.push(c.db);
	}
	engine_push(idle, pcm);
	const got = engine_take_cols(idle);

	/* 2. 512 columns filled it; the 513th dropped the oldest 256 */
	assert.ok(got);
	assert.equal(got.n, 256 + (600 - 512));
	assert.equal(got.first_hop, 256);
	/* 3. what is left is the tail of what the drained engine saw */
	const tail = Float32Array.from(all.slice(256).flatMap((c) => [...c]));

	assert.equal(golden_sha(got.db), golden_sha(tail));
});

test(
	"B12 When 3 s of quiet end a song, then the onset times start over: " +
	"the next song's onsetRate is a fresh engine's, give or take one onset",
	() =>
{
	/* 1. a beat, 6 s of digital silence, the beat again; and the same
	 * second beat on a fresh engine */
	const kit: t_drum[] = [[0, "kick"], [1, "snare"], [2, "kick"],
		[3, "snare"]];
	const paused = engine_create({ spectral: true });
	const fresh = engine_create({ spectral: true });

	feed((p) => engine_push(paused, p),
		concat(drums(120, 20, kit), silence(6), drums(120, 12, kit)));
	feed((p) => engine_push(fresh, p), drums(120, 12, kit));
	/* 2. the same rate of onsets, give or take one in the 4 s window (the
	 * hops fall at another phase); stale times counted gave 6 against 2 */
	near(engine_snapshot(paused).onsetRate,
		engine_snapshot(fresh).onsetRate, 0.25, "onsetRate");
});

test(
	"B13 I, LRA and DR are measured over at most the last hour: the value " +
	"lists hold at most LOUD_VALUES_MAX and DR_BLOCKS_MAX",
	() =>
{
	/* 1. an engine whose last hour was quiet (-40 LUFS), set up directly */
	const e = engine_create({ spectral: false });
	const quiet = 10 ** ((-40 + 0.691) / 10);

	e.gated = new Array(LOUD_VALUES_MAX).fill(quiet);
	e.shortTerm = new Array(LOUD_VALUES_MAX).fill(quiet);
	for (const list of [e.drRmsL, e.drRmsR, e.drPkL, e.drPkR])
		list.push(...new Array(DR_BLOCKS_MAX).fill(0.01));
	/* 2. 10 s of a loud tone: the lists stay at their limits, the oldest
	 * values went, and I moved toward the tone */
	feed((p) => engine_push(e, p), sine(1000, -10, 10));
	assert.equal(e.gated.length, LOUD_VALUES_MAX);
	assert.equal(e.shortTerm.length, LOUD_VALUES_MAX);
	assert.equal(e.drRmsL.length, DR_BLOCKS_MAX);
	assert.equal(e.drPkR.length, DR_BLOCKS_MAX);
	assert.ok(e.gated[e.gated.length - 1] > quiet * 100);
	assert.ok(engine_snapshot(e).I > -40);
});

test(
	"B14 engine_snapshot writes nothing: snapshots after every block and " +
	"one at the end give the same snapshot",
	() =>
{
	/* 1. the same drums into two engines; one is asked after every 100 ms */
	const kit: t_drum[] = [[0, "kick"], [1, "snare"], [2, "kick"],
		[2.5, "kick"], [3, "snare"]];
	const pcm = drums(118, 14, kit);
	const asked = engine_create({ spectral: true });
	const left = engine_create({ spectral: true });

	feed((p) =>
	{
		engine_push(asked, p);
		engine_snapshot(asked);
	}, pcm);
	feed((p) => engine_push(left, p), pcm);
	/* 2. the same answer, the necklace included */
	const a = engine_snapshot(asked), b = engine_snapshot(left);

	assert.ok(a.neck !== null, "a tempo locked and the necklace is named");
	assert.deepEqual(a, b);
});

test(
	"B16 Shorter smoothing makes the long-term spectrum and the balance " +
	"follow a change sooner, and 0 keeps nothing of the past; the default " +
	"is SMOOTH_DEFAULT; reset keeps the setting",
	() =>
{
	/* 1. the default, and a reset that keeps a setting */
	const fast_s = { lt_s: 0.5, bal_s: 0.3, feat_s: 0.3 };
	const off_s = { lt_s: 0, bal_s: 0, feat_s: 0 };
	const slow = engine_create({});
	const fast = engine_create({});
	const off = engine_create({});
	const pink_only = engine_create({});

	assert.deepEqual([slow.ltTau, slow.balTau, slow.featTau],
		[SMOOTH_DEFAULT.lt_s, SMOOTH_DEFAULT.bal_s, SMOOTH_DEFAULT.feat_s]);
	engine_set_smooth(fast, fast_s);
	engine_reset(fast);
	assert.deepEqual([fast.ltTau, fast.balTau, fast.featTau], [0.5, 0.3, 0.3]);
	engine_set_smooth(off, off_s);
	engine_set_smooth(pink_only, off_s);
	/* 2. 4 s of pink under a loud 100 Hz tone, then 2 s of the pink alone;
	 * the pink_only engine hears the same pink without the tone */
	const bed = pink(6, 0.05, 3);
	const sig = mix(bed, concat(sine(100, -10, 4), silence(2)));

	for (const e of [slow, fast, off])
		feed((p) => engine_push(e, p), sig);
	feed((p) => engine_push(pink_only, p), bed);
	/* 3. the fast one has let go of the tone: the 100 Hz row is lower, and
	 * so is the bass band */
	const r = Math.floor((ROWS * Math.log(100 / 20)) / Math.log(1000));
	const drop = engine_long_term_db(slow)[r] - engine_long_term_db(fast)[r];

	assert.ok(drop > 10, `100 Hz row: fast only ${drop.toFixed(1)} dB lower`);
	assert.ok(engine_snapshot(slow).bal[1] > engine_snapshot(fast).bal[1] + 3);
	/* 4. off holds nothing of the tone: it reads what the pink alone gives */
	const raw = engine_snapshot(off);
	const plain = engine_snapshot(pink_only);

	assert.deepEqual(engine_long_term_db(off), engine_long_term_db(pink_only));
	assert.deepEqual(raw.bal, plain.bal);
	assert.equal(raw.centroid, plain.centroid);
	assert.equal(raw.rolloff, plain.rolloff);
});
