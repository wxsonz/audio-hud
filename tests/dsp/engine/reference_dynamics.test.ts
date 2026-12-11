// Loudness range and the dynamics values (PLR, PSR, crest, DR, limiter hits)
// against an outside reference: EBU Tech 3342 and the definitions of each
// value, on synthetic signals whose answer follows from their waveform.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { concat, feed, sine } from "../../support/signals.ts";

/* Tech 3342: the meter's tolerance on LRA, LU */
const LRA_TOL = 1;
/* Tech 3341: on a loudness level, LU (the LRA edges are short-term levels) */
const LU_TOL = 0.1;
/* Tech 3341 cases 15-19: the true-peak tolerance, dB (+0.2 / -0.4); a
 * difference TP - loudness carries it */
const TP_OVER = 0.2;
const TP_UNDER = 0.4;
/* the K-weighting adds 0.0067 dB at 1 kHz over 997 Hz (BS.1770 tables) */
const K_1K = 0.0067;

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want.toFixed(3)}`);
}

/* a loudness-only engine (no gain) after `sig` */
function hear(sig: Float32Array): t_stats
{
	const e = engine_create({ spectral: false });

	feed((p) => engine_push(e, p), sig);
	return engine_snapshot(e);
}

/* a stereo 1 kHz sine, the Tech 3341/3342 tone */
function k1(dbfs: number, seconds: number): Float32Array
{
	return sine(1000, dbfs, seconds);
}

/* a square wave, `period` frames long, +-amp in both channels */
function square(period: number, amp: number, seconds: number): Float32Array
{
	const n = Math.round(seconds * 48000), out = new Float32Array(2 * n);

	for (let i = 0; i < n; i++)
	{
		const v = i % period < period / 2 ? amp : -amp;

		out[2 * i] = v;
		out[2 * i + 1] = v;
	}
	return out;
}

test(
	"Tech 3342 cases 1-3: two 20 s levels read the LRA of their difference " +
	"(+-1 LU), and its edges the two levels",
	() =>
{
	/* With 10 short-term values a second, each level holds 171 values and
	 * the 3 s windows across the step 29: the 10th percentile is the lower
	 * level, the 95th the upper (the 20 LU relative gate keeps all of
	 * them), so LRA = the step, and its edges are the levels themselves. */
	const cases: [number, number, number][] = [
		[-20, -30, 10], [-20, -15, 5], [-40, -20, 20],
	];

	for (const [a, b, lra] of cases)
	{
		const s = hear(concat(k1(a, 20), k1(b, 20)));
		const what = `${a} then ${b} dBFS`;

		near(s.LRA, lra, LRA_TOL, `LRA, ${what}`);
		near(s.lraLo, Math.min(a, b) + K_1K, LU_TOL, `low edge, ${what}`);
		near(s.lraHi, Math.max(a, b) + K_1K, LU_TOL, `high edge, ${what}`);
	}
});

test(
	"PLR and PSR: a steady stereo sine reads 0 dB (its loudness equals its " +
	"peak), the same sine in one channel 3.01 dB",
	() =>
{
	/* BS.1770 makes a stereo sine of peak X dBFS read X LUFS, and one
	 * channel of it 3.01 LU less; its true peak stays X. PLR = TPmax - I,
	 * PSR = TP (3 s) - S. The sines start at a zero crossing, so the onset
	 * adds no overshoot to TPmax. */
	const both = hear(k1(-14, 8));
	const one = hear(sine(997, -14, 8, { right: 0 }));

	for (const [s, want, what] of [
		[both, 0, "stereo"], [one, 3.0103, "one channel"],
	] as [t_stats, number, string][])
	{
		const lo = want - TP_UNDER - LU_TOL, hi = want + TP_OVER + LU_TOL;

		assert.ok(s.PLR >= lo && s.PLR <= hi,
			`PLR ${what}: ${s.PLR.toFixed(3)} not in [${lo}, ${hi}]`);
		assert.ok(s.PSR >= lo && s.PSR <= hi,
			`PSR ${what}: ${s.PSR.toFixed(3)} not in [${lo}, ${hi}]`);
	}
});

test(
	"Crest factor: a sine reads 3.01 dB, a square wave 0 dB",
	() =>
{
	/* crest = sample peak over RMS (3 s). A sine of peak A has RMS A/sqrt2
	 * (20 log10 sqrt2 = 3.0103); 1 kHz at 48 kHz has a sample on each
	 * crest. A square of +-A has RMS A. */
	near(hear(k1(-10, 4)).crest, 3.0103, 0.01, "sine");
	near(hear(square(48, 0.3, 4)).crest, 0, 0.01, "square");
});

test(
	"Crest factor of a sine in one channel only is the sine's: 3.01 dB",
	() =>
{
	/* the waveform's peak over its RMS does not depend on the channel it is
	 * in; FIELDS.md says "peak over RMS, last 3 s" */
	near(hear(sine(997, -10, 4, { right: 0 })).crest, 3.0103, 0.01,
		"one channel");
});

test(
	"DR (TT meter): a sine reads 0 dB, a square wave -3.01 dB",
	() =>
{
	/* The TT DR meter: per channel and 3 s block, RMS = sqrt(2 mean(x^2))
	 * and the block peak; DR = 2nd-highest block peak over the RMS of the
	 * loudest 20 % of blocks, then the mean of the channels. A sine of
	 * peak A: RMS sqrt(2 A^2 / 2) = A, so 0 dB. A square of +-A: RMS
	 * sqrt(2 A^2) = A sqrt2, so -3.0103 dB. 9 s = 3 blocks (2 are needed);
	 * each block holds whole periods. */
	near(hear(k1(-10, 9)).DR, 0, 0.01, "sine");
	near(hear(square(48, 0.3, 9)).DR, -3.0103, 0.01, "square");
});

test(
	"Limiter hits: a steady sine reads the share of its samples within " +
	"0.5 dB of its peak, per second",
	() =>
{
	/* The definition counted on the signal itself: of the last second's
	 * samples, those at or above 10^(-0.5 / 20) of the 3 s peak (about
	 * 21.4 % of a sine's). +-6: the engine's 0.944 for 0.94406 adds 4. */
	const sig = sine(997, -6, 4);
	const last = sig.subarray(sig.length - 2 * 48000);
	let peak = 0, want = 0;

	for (const v of sig.subarray(sig.length - 6 * 48000))
		peak = Math.max(peak, Math.abs(v));
	for (let i = 0; i < last.length; i += 2)
	{
		if (Math.max(Math.abs(last[i]), Math.abs(last[i + 1]))
			>= peak * 10 ** (-0.5 / 20))
			want++;
	}
	near(hear(sig).hits, want, 6, "hits per second");
});
