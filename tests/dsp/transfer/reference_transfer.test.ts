// The transfer curve against an outside reference: known systems (a gain, a
// delay, a one-pole low-pass, a peaking biquad) applied to seeded noise, so
// each band's gain is the system's |H| averaged over the band, the delay is
// the one put in, and the coherence follows from how much of B is A.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FMIN, LOG_SPAN, RATE, XF_BANDS } from "../../../shared/index.ts";
import
{
	transfer_create, transfer_push_a, transfer_push_b, transfer_update,
} from "../../../dsp/transfer/index.ts";
import type { t_transfer_result } from "../../../dsp/transfer/index.ts";
import { filtered_copy } from "../../support/signals.ts";
import { noise_stereo, noise_white } from "../../support/noise.ts";

/* a frequency response: (re, im) of H at w rad/sample */
type t_response = (w: number) => [number, number];

/* the bands the short (4096-point) transform gives fewer than 3 bins are
 * read from a 16384-point one (CONTRACT B5) */
const SHORT_N = 4096;
const LOW_BINS = 3;
const SECONDS = 10;

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want.toFixed(3)}`);
}

/* the edges of band i, Hz: XF_BANDS log bands from FMIN to FMAX */
function band_edges(i: number): [number, number]
{
	return [
		FMIN * Math.exp((LOG_SPAN * i) / XF_BANDS),
		FMIN * Math.exp((LOG_SPAN * (i + 1)) / XF_BANDS),
	];
}

/* is band i read from the long transform? fewer than 3 bins of the short */
function is_low_band(i: number): boolean
{
	const [lo, hi] = band_edges(i), df = RATE / SHORT_N;

	return Math.ceil(hi / df) - Math.ceil(lo / df) < LOW_BINS;
}

/* A and B in pieces of 4096 frames, read every 0.5 s as the worker does;
 * the last answer */
function measure(a: Float32Array, b: Float32Array): t_transfer_result | null
{
	/* 1. push both, ask for the curve every half second of B */
	const x = transfer_create(), piece = 8192, every = RATE;
	let next = every, last: t_transfer_result | null = null;

	for (let i = 0; i < a.length; i += piece)
	{
		transfer_push_a(x, a.subarray(i, i + piece));
		transfer_push_b(x, b.subarray(i, i + piece));
		if (i + piece >= next)
		{
			next += every;
			last = transfer_update(x);
		}
	}
	return last;
}

/* the gain of band i in dB: the H1 estimate of a band is the mean of the
 * complex H over its bins weighted by the input power, so for white input
 * it is |mean of H over the band| (64 midpoints) */
function band_db(h: t_response, i: number): number
{
	const [lo, hi] = band_edges(i);
	let re = 0, im = 0;

	for (let k = 0; k < 64; k++)
	{
		const f = lo + ((k + 0.5) * (hi - lo)) / 64;
		const [r, j] = h((2 * Math.PI * f) / RATE);

		re += r / 64;
		im += j / 64;
	}
	return 20 * Math.log10(Math.hypot(re, im));
}

/* H(e^jw) of a biquad b / a (a0 = 1) */
function biquad_response(b: number[], a: number[]): t_response
{
	return (w) =>
	{
		const nr = b[0] + b[1] * Math.cos(w) + b[2] * Math.cos(2 * w);
		const ni = -b[1] * Math.sin(w) - b[2] * Math.sin(2 * w);
		const dr = a[0] + a[1] * Math.cos(w) + a[2] * Math.cos(2 * w);
		const di = -a[1] * Math.sin(w) - a[2] * Math.sin(2 * w);
		const d2 = dr * dr + di * di;

		return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
	};
}

/* a biquad over each channel of interleaved stereo */
function biquad(sig: Float32Array, b: number[], a: number[]): Float32Array
{
	/* 1. direct form I, one channel after the other */
	const out = new Float32Array(sig.length);

	for (let ch = 0; ch < 2; ch++)
	{
		let x1 = 0, x2 = 0, y1 = 0, y2 = 0;

		for (let i = ch; i < sig.length; i += 2)
		{
			const y = b[0] * sig[i] + b[1] * x1 + b[2] * x2 - a[1] * y1
				- a[2] * y2;

			x2 = x1;
			x1 = sig[i];
			y2 = y1;
			y1 = y;
			out[i] = y;
		}
	}
	return out;
}

/* seeded white noise in both channels, rms 0.1 */
function white(seed: number): Float32Array
{
	const n = SECONDS * RATE;

	return noise_stereo(noise_white(n, 0.1, seed),
		noise_white(n, 0.1, seed + 100));
}

/* every band's gain against h, coherence above coh_min, and the delay */
function check_curve(
	r: t_transfer_result | null, h: t_response, delay_frames: number,
	what: string): void
{
	/* 1. a curve exists and the delay is the one put in, to a sample */
	assert.ok(r, `${what}: no curve`);
	near(r.delayMs, (delay_frames / RATE) * 1000, 1000 / RATE,
		`${what}: delay ms`);
	/* 2. each band: the gain within 0.1 dB, the coherence above 0.98. Noise
	 * free, the H1 estimate is exact but for the system's impulse response
	 * crossing the frame edges, under 1 % of a 4096 frame here (the biquad
	 * rings about 31 samples, the one-pole 3) */
	for (let i = 0; i < XF_BANDS; i++)
	{
		const f = Math.round(band_edges(i)[0]);

		near(r.h[i], band_db(h, i), 0.1,
			`${what}: gain of band ${i} (${f} Hz)`);
		assert.ok(r.coh[i] > 0.98,
			`${what}: coherence of band ${i} (${f} Hz) ${r.coh[i]}`);
	}
}

test(
	"A pure gain of +6.02 dB reads +6.02 dB in every band, coherence 1, " +
	"no delay",
	() =>
{
	const a = white(1);

	check_curve(measure(a, a.map((v) => v * 2)), () => [2, 0], 0, "gain x2");
});

test(
	"A pure delay of 480 frames reads 10.00 ms, 0 dB in every band, " +
	"coherence 1",
	() =>
{
	/* GCC-PHAT of a pure delay peaks at the delay exactly */
	const a = white(2);

	check_curve(measure(a, filtered_copy(a, 480, 1, 1)), () => [1, 0], 480,
		"delay");
});

test(
	"A one-pole low-pass (y += 0.35 (x - y)) behind a 10 ms delay reads " +
	"its |H| in every band and the delay",
	() =>
{
	/* H(z) = p / (1 - (1 - p) z^-1), p = 0.35: -3 dB at 3.3 kHz, -13 dB at
	 * 20 kHz. GCC-PHAT sees the phase of H too, but the inverse transform
	 * of H / |H| of this filter peaks at lag 0 (0.88 against 0.27 at lag 1,
	 * computed outside the engine), so the lag is the delay. */
	const p = 0.35, a = white(3);
	const h: t_response = (w) =>
	{
		const dr = 1 - (1 - p) * Math.cos(w), di = (1 - p) * Math.sin(w);
		const d2 = dr * dr + di * di;

		return [(p * dr) / d2, (-p * di) / d2];
	};

	check_curve(measure(a, filtered_copy(a, 480, 1, p)), h, 480, "one-pole");
});

test(
	"A peaking biquad (+6 dB at 1 kHz, Q 2, RBJ) reads its |H| averaged " +
	"over every band",
	() =>
{
	/* 1. the RBJ cookbook peaking EQ, normalised to a0 = 1 */
	const amp = 10 ** (6 / 40), w0 = (2 * Math.PI * 1000) / RATE;
	const alpha = Math.sin(w0) / (2 * 2), c = Math.cos(w0);
	const a0 = 1 + alpha / amp;
	const b = [(1 + alpha * amp) / a0, (-2 * c) / a0, (1 - alpha * amp) / a0];
	const a = [1, (-2 * c) / a0, (1 - alpha / amp) / a0];
	/* 2. its phase-only response also peaks at lag 0 (0.996), so the lag
	 * is 0 */
	const x = white(4);

	check_curve(measure(x, biquad(x, b, a)), biquad_response(b, a), 0,
		"peak EQ");
});

test(
	"B = 0.1 A + independent noise reads coherence near 0 (0.0099 true)",
	() =>
{
	/* 1. With A and the noise N of equal power, coherence = |0.1|^2 /
	 * (0.01 + 1) = 0.0099 in every band. The estimate of a coherence near
	 * 0 from n independent averages is about Beta(1, n - 1): mean 1/n,
	 * P(> x) = (1 - x)^(n - 1). A band of the long transform has 1-3 bins
	 * over a 2 s average of frames overlapping 75 % (n about 25): P(> 0.3)
	 * = 2e-4. The others have n of 140 or more: P(> 0.1) = 4e-7. */
	const a = white(5), noise = white(6);
	const r = measure(a, a.map((v, i) => 0.1 * v + noise[i]));

	assert.ok(r, "no curve: the 0.1 A part found no lag");
	/* 2. every band */
	for (let i = 0; i < XF_BANDS; i++)
	{
		const most = is_low_band(i) ? 0.3 : 0.1;

		assert.ok(r.coh[i] < most,
			`coherence of band ${i} (${Math.round(band_edges(i)[0])} Hz) ` +
			`${r.coh[i].toFixed(3)}, at most ${most}`);
	}
});

test(
	"Independent noise as B: no lag is found, so no curve is shown (the " +
	"truth: B holds nothing of A)",
	() =>
{
	/* the GCC-PHAT peak of unrelated noise over 16384 samples is about
	 * 4 / sqrt(32768) = 0.02, under the 0.05 the lag needs */
	assert.equal(measure(white(7), white(8)), null);
});
