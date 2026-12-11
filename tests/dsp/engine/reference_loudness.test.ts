// Loudness and peaks against an outside reference: ITU-R BS.1770-4 and the
// EBU Tech 3341 test signals, synthesised here. Every expected value comes
// from the standard's definitions; the derivation is in the comment.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot, engine_take_lanes,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import { concat, feed, silence, sine } from "../../support/signals.ts";

/* BS.1770-4 Table 1 (the shelf) and Table 2 (the RLB high-pass) at 48 kHz,
 * typed from the standard: numerator b, denominator a (a0 = 1) */
const KW_B1 = [1.53512485958697, -2.69169618940638, 1.19839281085285];
const KW_A1 = [1, -1.69065929318241, 0.73248077421585];
const KW_B2 = [1, -2, 1];
const KW_A2 = [1, -1.99004745483398, 0.99007225036621];
/* Tech 3341 (v3): the meter's tolerance on M, S and I, LU */
const LU_TOL = 0.1;
/* Tech 3341 cases 15-19: the true-peak tolerance, dB (+0.2 / -0.4) */
const TP_OVER = 0.2;
const TP_UNDER = 0.4;

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want.toFixed(3)}`);
}

/* v is within [want - under, want + over] */
function within(
	v: number, want: number, tol: [number, number], what: string): void
{
	const [under, over] = tol;

	assert.ok(v >= want - under && v <= want + over,
		`${what}: ${v.toFixed(3)} not in ${want.toFixed(3)} -${under} ` +
		`+${over}`);
}

/* a loudness-only engine (no gain: engine_create starts at 0 dB) that has
 * heard `sig` */
function run(sig: Float32Array): t_engine
{
	const e = engine_create({ spectral: false });

	feed((p) => engine_push(e, p), sig);
	return e;
}

/* |H|^2 of a biquad at w rad/sample */
function biquad_mag2(b: number[], a: number[], w: number): number
{
	const mag2 = (k: number[]): number =>
		(k[0] + k[1] * Math.cos(w) + k[2] * Math.cos(2 * w)) ** 2
		+ (k[1] * Math.sin(w) + k[2] * Math.sin(2 * w)) ** 2;

	return mag2(b) / mag2(a);
}

/* the K-weighting gain in dB at f, from the standard's coefficients */
function k_weight_db(f: number): number
{
	const w = (2 * Math.PI * f) / 48000;

	return 10 * Math.log10(biquad_mag2(KW_B1, KW_A1, w)
		* biquad_mag2(KW_B2, KW_A2, w));
}

/* BS.1770-4 eq. 2: L = -0.691 + 10 log10(sum over channels of the mean
 * square after K-weighting); a sine of peak level dbfs has mean square
 * A^2 / 2 in each of `channels` channels */
function sine_lufs(dbfs: number, f: number, channels: number): number
{
	const a = 10 ** (dbfs / 20);

	return -0.691 + 10 * Math.log10((channels * a * a) / 2) + k_weight_db(f);
}

/* a stereo 1 kHz sine, the Tech 3341 tone */
function k1(dbfs: number, seconds: number): Float32Array
{
	return sine(1000, dbfs, seconds);
}

test(
	"BS.1770: a 0 dBFS 997 Hz sine in one channel only reads -3.01 LKFS " +
	"(M, S and I)",
	() =>
{
	/* the standard's calibration sentence; the Table 1/2 filter gives
	 * +0.691 dB at 997 Hz, so -0.691 + 10 log10(1/2) + 0.691 = -3.0103 */
	const s = engine_snapshot(run(sine(997, 0, 10, { right: 0 })));

	near(sine_lufs(0, 997, 1), -3.0103, 0.0005, "the reference itself");
	near(s.M, -3.0103, LU_TOL, "M");
	near(s.S, -3.0103, LU_TOL, "S");
	near(s.I, -3.0103, LU_TOL, "I");
});

test(
	"Tech 3341 cases 1 and 2: a stereo 1 kHz sine at -23 and -33 dBFS " +
	"reads M, S and I of -23.0 and -33.0 LUFS (+-0.1); sample and true " +
	"peak read its peak",
	() =>
{
	for (const level of [-23, -33])
	{
		/* 1. the loudness: the spec's value, with its tolerance */
		const e = run(k1(level, 20));
		const s = engine_snapshot(e);

		near(s.M, level, LU_TOL, `M at ${level}`);
		near(s.S, level, LU_TOL, `S at ${level}`);
		near(s.I, level, LU_TOL, `I at ${level}`);
		/* 2. 1 kHz at 48 kHz puts a sample on every crest (48 samples per
		 * period), so the sample peak is the sine's peak; the true peak too */
		near(s.SPKmax, level, 0.01, `sample peak at ${level}`);
		within(s.TPmax, level, [TP_UNDER, TP_OVER], `true peak at ${level}`);
		/* 3. the lane point of the last 100 ms carries the same M, S, TP */
		const lane = engine_take_lanes(e).at(-1);

		assert.ok(lane, "no lane point");
		near(lane.m, level, LU_TOL, `lane m at ${level}`);
		near(lane.s, level, LU_TOL, `lane s at ${level}`);
		within(lane.p, level, [TP_UNDER, TP_OVER], `lane p at ${level}`);
	}
});

test(
	"Tech 3341 cases 3, 4 and 5: the gating sequences read I = -23.0 LUFS " +
	"(+-0.1)",
	() =>
{
	/* case 3: the -36 parts fall under the relative gate (-10 LU) */
	const c3 = concat(k1(-36, 10), k1(-23, 60), k1(-36, 10));
	/* case 4: -72 under the absolute gate (-70), -36 under the relative */
	const c4 = concat(
		k1(-72, 10), k1(-36, 10), k1(-23, 60), k1(-36, 10), k1(-72, 10));
	/* case 5: -26 / -20 / -26 for 20 / 20.1 / 20 s: nothing is gated and
	 * the energy mean is 10 log10((20 * 10^-2.6 + 20.1 * 10^-2 + 20 *
	 * 10^-2.6) / 60.1) = -23.0 */
	const c5 = concat(k1(-26, 20), k1(-20, 20.1), k1(-26, 20));

	near(engine_snapshot(run(c3)).I, -23, LU_TOL, "case 3");
	near(engine_snapshot(run(c4)).I, -23, LU_TOL, "case 4");
	near(engine_snapshot(run(c5)).I, -23, LU_TOL, "case 5");
});

test(
	"The K-weighting: a stereo -23 dBFS sine reads -23 - 0.691 + K(f) LUFS, " +
	"K from the BS.1770 filter tables",
	() =>
{
	for (const f of [50, 100, 2000, 10000])
	{
		/* K(50) = -3.93 dB, K(100) = -1.13, K(2000) = +3.07, K(10000) =
		 * +4.04: a wrong coefficient in the meter moves these */
		const s = engine_snapshot(run(sine(f, -23, 3)));

		near(s.M, sine_lufs(-23, f, 2), LU_TOL, `M at ${f} Hz`);
		near(s.S, sine_lufs(-23, f, 2), LU_TOL, `S at ${f} Hz`);
	}
});

test(
	"The momentary window is 400 ms and the short-term window 3 s: a burst " +
	"half a window long reads 3.01 LU under its level at the most",
	() =>
{
	/* 1. a 200 ms burst at -20 dBFS: the 400 ms window that holds all of it
	 * (one always exists on the 100 ms grid) reads its energy over 0.4 s,
	 * -20 + 10 log10(0.2 / 0.4); every other window reads less */
	const burst_m = concat(silence(0.5), k1(-20, 0.2), silence(1));
	const m = engine_snapshot(run(burst_m));
	const level = sine_lufs(-20, 1000, 2);

	near(m.Mmax, level + 10 * Math.log10(0.5), LU_TOL, "Mmax of 200 ms");
	/* 2. a 1.5 s burst: the same for the 3 s window */
	const burst_s = concat(silence(0.5), k1(-20, 1.5), silence(3.5));
	const s = engine_snapshot(run(burst_s));

	near(s.Smax, level + 10 * Math.log10(0.5), LU_TOL, "Smax of 1.5 s");
	near(s.Mmax, level, LU_TOL, "Mmax of 1.5 s (a whole window inside)");
});

test(
	"True peak: phase-shifted sines at fs/4, fs/6 and fs/8 read the peak " +
	"of the waveform, not of its samples (Tech 3341 cases 15-19 kind)",
	() =>
{
	/* sine(f, A, phase): sample i is A sin(2 pi f i / fs + phase).
	 * fs/4 at 0: samples 0, A, 0, -A: sample peak = true peak = A.
	 * fs/4 at 45 deg: samples +-A sin 45 = 0.7071 A: the sample peak is
	 * 3.01 dB under the true peak A. fs/6 at 60 deg: samples A sin 60 =
	 * 0.8660 A (1.25 dB under). fs/8 at 67.5 deg: A sin 67.5 = 0.9239 A
	 * (0.69 dB under). The levels below are chosen so the sample peak is
	 * -6 dBFS (0 dBFS in the last). The sines start with a jump from
	 * silence (0.87 A at fs/6) whose band-limited waveform rings over the
	 * crest, so TPmax holds that onset: the steady reading is TP, the last
	 * 400 ms. (The Annex 2 example interpolator itself, run on these
	 * samples outside the engine, reads +0.05, -0.30 and -0.01 dB at fs/4
	 * 45, fs/6 60 and fs/8 67.5: inside Tech 3341's +0.2 / -0.4.) */
	const cases: [number, number, number, number, string][] = [
		[12000, 0, -6, -6, "fs/4 at 0 deg"],
		[12000, 45, -6 - 20 * Math.log10(Math.SQRT1_2), -6, "fs/4 at 45"],
		[8000, 60, -6 - 20 * Math.log10(Math.sin(Math.PI / 3)), -6,
			"fs/6 at 60"],
		[6000, 67.5, -6 - 20 * Math.log10(Math.sin((3 * Math.PI) / 8)), -6,
			"fs/8 at 67.5"],
		[12000, 45, -20 * Math.log10(Math.SQRT1_2), 0, "fs/4 at 45, 0 dBFS"],
	];

	for (const [f, deg, true_peak, sample_peak, what] of cases)
	{
		const sig = sine(f, true_peak, 3, { phase: (deg * Math.PI) / 180 });
		const s = engine_snapshot(run(sig));

		near(s.SPK, sample_peak, 0.01, `${what}: sample peak (400 ms)`);
		within(s.TP, true_peak, [TP_UNDER, TP_OVER], `${what}: TP (400 ms)`);
	}
});

test(
	"Overs and clips: a sine at +1 dBFS counts the samples past 1.0 and " +
	"past 0.9999 that its waveform has",
	() =>
{
	/* 1. |A sin t| > c for a fraction 1 - (2 / pi) asin(c / A) of the
	 * time. 997 Hz is prime to 48000, so 1 s of samples visits 48000
	 * evenly spaced phases: the count is that fraction of the samples, to
	 * the 4 crossings of the edge per period at most (2 s: +-8, and a
	 * float32 sample on the edge may fall either way: +-12) */
	const a = 10 ** (1 / 20), n = 2 * 48000;
	const want = (c: number): number =>
		n * (1 - (2 / Math.PI) * Math.asin(c / a));
	const s = engine_snapshot(run(sine(997, 1, 2)));

	near(s.overs, want(1), 12, "overs (> 1.0)");
	near(s.clips, want(0.9999), 12, "clips (>= 0.9999)");
});
