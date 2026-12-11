// Tone and balance values against an outside reference: sines and noises of
// a spectrum set in code (white, 1/f pink and 1/f^2 brown built in the
// frequency domain, brick walls), whose centroid, flatness, slope, rolloff,
// cutoff, band balance and level follow from the definitions in FIELDS.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot, engine_take_lanes,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import
{
	fft_row_edge, fft_row_of_freq, fft_rows_in,
} from "../../../dsp/fft/index.ts";
import { BAL } from "../../../shared/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { feed, mix, sine } from "../../support/signals.ts";
import
{
	noise_shaped, noise_stereo, noise_white,
} from "../../support/noise.ts";

/* 2^19 samples, 10.9 s: one period of the shaped noises */
const LONG = 1 << 19;
/* Balance tolerance per band, dB: 3 sigma of a band's 1.5 s average. The
 * sub band (20-60 Hz) has 7 bins of the 8192 transform, about 3.5
 * independent, over about 37 independent frames: sigma 0.4 dB; the bass
 * band 32 bins (sigma 0.17); the others hundreds (under 0.1). */
const BAL_TOL = [1.5, 0.6, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3];

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(4)} not within +-${tol} of ${want.toFixed(4)}`);
}

/* a spectral engine (no gain) that has heard `sig` */
function run(sig: Float32Array): t_engine
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return e;
}

function hear(sig: Float32Array): t_stats
{
	return engine_snapshot(run(sig));
}

/* the same mono noise in both channels */
function both(x: Float64Array): Float32Array
{
	return noise_stereo(x, x);
}

/* a periodic noise played two periods long */
function twice(x: Float64Array): Float64Array
{
	const out = new Float64Array(2 * x.length);

	out.set(x);
	out.set(x, x.length);
	return out;
}

/* amplitude spectrum f^-power between lo and hi Hz, 0 outside */
function shape(power: number, lo: number, hi: number): (f: number) => number
{
	return (f) => (f >= lo && f <= hi ? f ** -power : 0);
}

/* the balance the BAL bands of a noise should read: each band's mean row
 * power against the median band. A row's power is twice the integral of
 * the one-sided power density over the row's edges (full-scale sine = 0
 * dB), so for density d(f) it is the integral of d between them. */
function bal_of(density: (f: number) => number): number[]
{
	/* 1. each band's mean row power, by the midpoint rule inside each row */
	const levels = BAL.map(([, f0, f1]) =>
	{
		let sum = 0;
		const rows = fft_rows_in(f0, f1);

		for (const r of rows)
		{
			const lo = fft_row_edge(r), hi = fft_row_edge(r + 1);

			for (let k = 0; k < 64; k++)
				sum += density(lo + ((k + 0.5) * (hi - lo)) / 64)
					* ((hi - lo) / 64);
		}
		return 10 * Math.log10(sum / rows.length);
	});
	/* 2. against the median of the eight (the mean of the middle two) */
	const sorted = [...levels].sort((a, b) => a - b);
	const median = (sorted[3] + sorted[4]) / 2;

	return levels.map((v) => v - median);
}

test(
	"Centroid of a single sine is its frequency",
	() =>
{
	/* The power centroid of a Hann-windowed sine's spectrum is the sine's
	 * frequency: computed outside the engine (a direct DFT of the windowed
	 * samples) it is within 0.001 Hz at 200, 1000 and 5000 Hz for any
	 * phase. After 4 s the onset's spread weighs e^(-4/0.3) in the 0.3 s
	 * average. */
	for (const f of [200, 1000, 5000])
		near(hear(sine(f, -20, 4)).centroid, f, 0.5, `centroid at ${f} Hz`);
});

test(
	"Flatness of white noise is near 1 (0.983 for the 0.3 s average), of " +
	"a sine near 0",
	() =>
{
	/* 1. White noise has a flat spectrum: flatness 1. The engine reads the
	 * geometric over the arithmetic mean of a 0.3 s average of 2048-point
	 * Hann periodograms (100 Hz-16 kHz); each averaged bin is about
	 * Gamma(k) with k = 1 / (a / (2 - a) * (1 + 2 sum rho_j^2 (1-a)^j)),
	 * a = 0.0349 per hop, rho^2 = 0.4345, 0.0278 at 1 and 2 hops of
	 * overlap: k = 29.8, and E[flatness] = exp(psi(k) - ln k) = 0.983.
	 * The model is approximate: +-0.01. */
	const white = noise_white(4 * 48000, 0.1, 1);

	near(hear(both(white)).flatness, 0.9832, 0.01, "white noise");
	/* 2. A sine's spectrum is one line: geometric mean 0. Its Hann leakage
	 * gives under 1e-11 (direct DFT outside the engine); the onset's
	 * spread left in the 0.3 s average after 4 s about 1e-5. */
	const s = hear(sine(1000, -20, 4));

	assert.ok(s.flatness < 1e-3, `sine flatness ${s.flatness}`);
});

test(
	"Slope: white noise reads 0 dB/oct, 1/f pink -3.01, 1/f^2 brown -6.02 " +
	"(per-Hz tilt, pink = -3)",
	() =>
{
	/* slope is the per-Hz dB/oct of the long-term spectrum over 100 Hz-10
	 * kHz: 10 log10 of a power density f^-p falls 3.0103 p dB per octave.
	 * The noises are built with exactly that density (pink and brown from
	 * 5 Hz, so no edge leaks into 100 Hz), played twice (21.8 s) so the
	 * start is forgotten (see the next test). +-0.05: the line fits 170
	 * rows of a 4 s average (the same fit of the mean of all columns errs
	 * by 0.01, sigma), plus the 0.0103 of `slope - 3` for -3.0103. */
	const cases: [number, number, string][] = [
		[0, 0, "white"], [0.5, -3.0103, "pink"], [1, -6.0206, "brown"],
	];

	for (const [power, want, what] of cases)
	{
		const x = noise_shaped(LONG, shape(power, 5, 24000), 0.1, 7);

		near(hear(both(twice(x))).slope, want, 0.05, `${what} slope`);
	}
});

test(
	"Slope of pink noise 10.9 s after the first sound is already -3.01",
	() =>
{
	/* The music heard so far is pink: its slope is -3.0103 from the first
	 * full window on. A long-term spectrum that starts from the first
	 * heard hop, while its long windows still hold the silence before the
	 * sound, reads the rows below 3 kHz 10 log10(1 - e^(-t / 4 s)) dB low
	 * (-0.29 dB at 10.9 s) and the slope tilts up. */
	const x = noise_shaped(LONG, shape(0.5, 5, 24000), 0.1, 7);

	near(hear(both(x)).slope, -3.0103, 0.05, "pink slope at 10.9 s");
});

test(
	"Balance: pink noise reads 0 dB in all 8 bands, white noise the tilt " +
	"of its density against pink",
	() =>
{
	/* bal is each BAL band's mean row power against the median band; the
	 * expected values integrate the noise's density over the rows of each
	 * band (bal_of). Pink: 0 everywhere. White: +3 dB per octave of the
	 * band: -14.5 (sub), -8.8, -4.5, -1.5, +1.5, +5.1, +8.5, +11.5 (air). */
	const pink = noise_shaped(LONG, shape(0.5, 5, 24000), 0.1, 8);
	const white = noise_shaped(LONG, shape(0, 5, 24000), 0.1, 9);
	const cases: [Float64Array, (f: number) => number, string][] = [
		[pink, (f) => 1 / f, "pink"], [white, () => 1, "white"],
	];

	for (const [x, density, what] of cases)
	{
		const bal = hear(both(x)).bal, want = bal_of(density);

		for (let b = 0; b < BAL.length; b++)
			near(bal[b], want[b], BAL_TOL[b], `${what}, band ${BAL[b][0]}`);
	}
});

test(
	"Balance of a single sine: only its band stands out",
	() =>
{
	/* A 1414 Hz sine lies in the 1-2 kHz band; its Hann leakage at the
	 * edges of that band (17 bins of the 2048 transform away) is under
	 * -80 dB, so every other band is at least 40 dB under it. */
	const bal = hear(sine(1414, -20, 4)).bal;
	const band = BAL.findIndex(([, lo, hi]) => 1414 >= lo && 1414 < hi);

	for (let b = 0; b < BAL.length; b++)
	{
		if (b !== band)
			assert.ok(bal[band] - bal[b] >= 40,
				`band ${BAL[b][0]} is ${(bal[band] - bal[b]).toFixed(1)} dB ` +
				`under ${BAL[band][0]}`);
	}
});

test(
	"Rolloff of white noise cut at 8 kHz is 7.6 kHz: 95 % of a flat " +
	"spectrum lies below 0.95 of its edge",
	() =>
{
	/* +-100 Hz: one bin (23.4 Hz) of the 2048 spectrum it is read from,
	 * plus 3 sigma of the 0.3 s average (the top 5 % is 17 bins over
	 * about 30 independent frames: sigma 25 Hz) */
	const x = noise_shaped(1 << 18, shape(0, 1, 8000), 0.1, 10);

	near(hear(both(x)).rolloff, 0.95 * 8000, 100, "rolloff");
});

test(
	"Cutoff of pink noise cut at 12 kHz is the row of 12 kHz, and steep",
	() =>
{
	/* Past a brick wall the Hann leakage of the 512 transform (the rows
	 * above 3.6 kHz) falls under -35 dB at 2 bins, 188 Hz: less than one
	 * row (330 Hz at 12 kHz). So the highest row within 35 dB of the
	 * 1-8 kHz mean is the row of 12 kHz or the next; 6 rows higher the
	 * level is down by far more than 25 dB, so the cutoff is steep. */
	const x = noise_shaped(LONG, shape(0.5, 5, 12000), 0.1, 11);
	const s = hear(both(x));
	const row = Math.round(fft_row_of_freq(12000));

	near(Math.round(fft_row_of_freq(s.cutoff)), row, 1, "cutoff row");
	assert.equal(s.steep, true, "a brick wall is steep");
});

test(
	"Level: a -20 dBFS sine reads -20 dB, white noise of rms 0.1 reads " +
	"-16.99 dB (dBFS: a full-scale sine is 0 dB)",
	() =>
{
	/* `level` is the sum of the latest 2048 spectrum on the scale where a
	 * full-scale sine is 0 dB (AES17 dBFS): a sine of peak A reads
	 * 20 log10 A, a noise of rms s reads 20 log10 s + 3.01. One frame of
	 * noise: the windowed energy has sigma 2.8 % (0.12 dB); +-0.6 dB is
	 * 5 sigma. */
	near(hear(sine(1000, -20, 2)).level, -20, 0.05, "sine");
	near(hear(both(noise_white(2 * 48000, 0.1, 12))).level,
		-20 + 10 * Math.log10(2), 0.6, "white noise");
});

test(
	"heard: a sine at -65 dBFS is sound (above -70 dB), one at -75 dBFS is " +
	"not",
	() =>
{
	/* on the `level` scale a sine of peak X dBFS reads X dB */
	assert.equal(hear(sine(1000, -65, 1)).heard, true, "-65 dBFS");
	assert.equal(hear(sine(1000, -75, 1)).heard, false, "-75 dBFS");
});

test(
	"Lane bands: sines below 250 Hz, in 250 Hz-4 kHz and above 4 kHz read " +
	"their own level in lo, mid and hi",
	() =>
{
	/* the lane sums row powers, and rows conserve a sine's power: exactly
	 * where rows are wider than a bin, within the midpoint-rule error
	 * w^2 / 4 where a row is w < 1 bins wide (100 Hz: w = 0.47, 0.23 dB) */
	const e = run(mix(
		sine(100, -20, 2), sine(1000, -26, 2), sine(8000, -32, 2)));
	const lane = engine_take_lanes(e).at(-1);

	assert.ok(lane, "no lane point");
	near(lane.lo, -20, 0.3, "lo");
	near(lane.mid, -26, 0.1, "mid");
	near(lane.hi, -32, 0.1, "hi");
});
