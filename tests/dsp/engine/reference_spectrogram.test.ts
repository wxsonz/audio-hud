// The spectrogram columns against an outside reference: where a sine lands
// and at what level (full-scale sine = 0 dB), what each tier's FFT size can
// resolve, the absolute level of white noise, and when an impulse shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_take_cols,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import
{
	fft_row_edge, fft_row_freq, fft_row_of_freq, fft_rows_in,
} from "../../../dsp/fft/index.ts";
import { HOP, RATE, ROWS } from "../../../shared/index.ts";
import type { t_cols } from "../../../shared/index.ts";
import { concat, feed, mix, silence, sine } from "../../support/signals.ts";
import { noise_stereo, noise_white } from "../../support/noise.ts";

/* the three tiers (dsp/engine CONTRACT, PLAN.md): FFT size, the rows each
 * feeds alone (outside the crossfades at 250 Hz and 3 kHz), and how often
 * it is computed, in hops */
type t_tier = { n: number; lo: number; hi: number; every: number };

const TIERS: t_tier[] = [
	{ n: 8192, lo: 30, hi: 200, every: 4 },
	{ n: 2048, lo: 400, hi: 2400, every: 1 },
	{ n: 512, lo: 4000, hi: 16000, every: 1 },
];
/* the 8192 tier is computed at the first hop and then when the hop count
 * (1-based) is a multiple of 4 */
const EVERY_8192 = 4;

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want.toFixed(3)}`);
}

/* a spectral engine (no gain) that has heard `sig`, and every column */
function columns(sig: Float32Array): t_cols
{
	const e: t_engine = engine_create({});

	feed((p) => engine_push(e, p), sig);
	const cols = engine_take_cols(e);

	assert.ok(cols, "no columns");
	return cols;
}

/* the mean power (linear) of each row over the columns from `from` on */
function mean_power(cols: t_cols, from: number): Float64Array
{
	const out = new Float64Array(ROWS);

	for (let c = from; c < cols.n; c++)
	{
		for (let r = 0; r < ROWS; r++)
			out[r] += 10 ** (cols.db[c * ROWS + r] / 10) / (cols.n - from);
	}
	return out;
}

/* a bin-centred frequency: bin k of an n-point transform */
function bin(k: number, n: number): number
{
	return (k * RATE) / n;
}

test(
	"A sine lands in the row that holds its frequency, and the rows around " +
	"it sum to its level (full-scale sine = 0 dB)",
	() =>
{
	/* Rows wider than a bin take each bin's overlap, so they share a bin's
	 * power exactly; a row w < 1 bins wide takes the bin power interpolated
	 * at its centre times w, a midpoint rule whose error on a bin is at
	 * most w^2 / 4 (58.6 Hz: w = 0.27 in the 8192 tier, 0.08 dB; at 234 Hz
	 * the 2048 tier has w = 0.27 too). The +-1/3 octave sum leaves out
	 * leakage under -40 dB. Each sine is on a bin centre of its tier. */
	const cases: [number, number][] = [
		[bin(10, 8192), 0.13], [bin(40, 8192), 0.13], [bin(43, 2048), 0.05],
		[bin(53, 512), 0.05], [bin(171, 512), 0.05],
	];

	for (const [f, tol] of cases)
	{
		const cols = columns(sine(f, -20, 2));
		const last = cols.db.subarray((cols.n - 1) * ROWS);
		let sum = 0, top = 0;

		for (const r of fft_rows_in(f / 2 ** (1 / 3), f * 2 ** (1 / 3)))
			sum += 10 ** (last[r] / 10);
		for (let r = 0; r < ROWS; r++)
		{
			if (last[r] > last[top])
				top = r;
		}
		near(10 * Math.log10(sum), -20, tol, `power at ${f} Hz`);
		assert.equal(top, Math.round(fft_row_of_freq(f)),
			`${f} Hz peaks in row ${top} (${fft_row_freq(top).toFixed(1)} Hz)`);
	}
});

test(
	"A sine whose row is wider than its main lobe reads its level in that " +
	"one row",
	() =>
{
	/* 17718.75 Hz is bin 189 of the 512 tier, inside row 251 (17476-17954
	 * Hz) with 2.51 bins to each edge: the Hann main lobe (+-2 bins) is in
	 * the row, the leakage past 2.5 bins is -40 dB a side */
	const f = bin(189, 512);
	const cols = columns(sine(f, -20, 1));
	const row = Math.round(fft_row_of_freq(f));

	assert.equal(row, 251);
	near(cols.db[(cols.n - 1) * ROWS + row], -20, 0.05, `row ${row}`);
});

/* do two equal sines show as two? A row between their rows at least 3 dB
 * under both, in the mean power of the last 1.5 s */
function is_resolved(f1: number, f2: number): boolean
{
	/* 1. the mean spectrum of the two tones */
	const cols = columns(mix(sine(f1, -20, 2), sine(f2, -20, 2)));
	const p = mean_power(cols, Math.round((0.5 * RATE) / HOP));
	const r1 = Math.round(fft_row_of_freq(f1));
	const r2 = Math.round(fft_row_of_freq(f2));

	/* 2. the lowest row strictly between them */
	for (let r = r1 + 1; r < r2; r++)
	{
		if (p[r] * 2 <= Math.min(p[r1], p[r2]))
			return true;
	}
	return false;
}

test(
	"Each tier resolves two sines 4 of its bins apart and not 1 bin apart: " +
	"5.9 Hz bins below 250 Hz, 23.4 Hz to 3 kHz, 93.8 Hz above",
	() =>
{
	/* Bin-centred tones 4 bins apart share no bin (a Hann-windowed bin-
	 * centred sine has power in its bin and the two next to it only): the
	 * bins between them fall to 1/4 and 0 of a peak, so the rows between
	 * dip well past 3 dB. 1 bin apart, the bins between hold 1 + 1/4 of a
	 * peak each: no dip, one blob. */
	const bases: [number, number, string][] = [
		[16, 8192, "lows"], [43, 2048, "mids"], [64, 512, "highs"],
	];

	for (const [k, n, what] of bases)
	{
		assert.equal(is_resolved(bin(k, n), bin(k + 4, n)), true,
			`${what}: ${bin(k, n)} and ${bin(k + 4, n)} Hz (4 bins)`);
		assert.equal(is_resolved(bin(k, n), bin(k + 1, n)), false,
			`${what}: ${bin(k, n)} and ${bin(k + 1, n)} Hz (1 bin)`);
	}
});

test(
	"White noise of rms s reads 2 s^2 df / 24000 in the rows of each band " +
	"(the noise level on the full-scale-sine scale)",
	() =>
{
	/* A one-sided density s^2 / (RATE / 2) per Hz, on the scale where a
	 * sine of peak A reads A^2 (twice its mean square). Tolerance: 3 sigma
	 * of the mean over 330 columns: 63-125 Hz has 11 bins of the 8192
	 * transform over about 43 independent frames (sigma 0.28 dB); the
	 * others 43 bins over 175 or 330 frames (sigma 0.07 dB or less). */
	const x = noise_white(4 * RATE, 0.1, 21);
	const p = mean_power(columns(noise_stereo(x, x)), 47);
	const bands: [number, number, number][] = [
		[63, 125, 1], [1000, 2000, 0.25], [4000, 8000, 0.2],
	];

	for (const [f0, f1, tol] of bands)
	{
		const rows = fft_rows_in(f0, f1);
		const width = fft_row_edge(rows[rows.length - 1] + 1)
			- fft_row_edge(rows[0]);
		let sum = 0;

		for (const r of rows)
			sum += p[r];
		near(10 * Math.log10(sum),
			10 * Math.log10((2 * 0.01 * width) / (RATE / 2)), tol,
			`white noise ${f0}-${f1} Hz`);
	}
});

test(
	"An impulse shows in the column whose window is centred on it: the " +
	"delay is half the window of the tier (measured, see the diagnostic)",
	(t) =>
{
	/* 1. one impulse at frame n0 (a quarter into hop 30) between silences
	 * shorter than the 1 s silence gate */
	const n0 = 30 * HOP + 128;
	const pulse = new Float32Array(2).fill(0.5);
	const sig = concat(
		silence(n0 / RATE), pulse, silence(0.7 - 1 / RATE));
	const cols = columns(sig);

	/* 2. per tier: the column where the impulse is loudest, and the hop
	 * whose window (ending with the hop) is centred nearest the impulse
	 * among the hops that compute that tier */
	for (const tier of TIERS)
	{
		const rows = fft_rows_in(tier.lo, tier.hi);
		let best = 0, best_p = -1;

		for (let c = 0; c < cols.n; c++)
		{
			let p = 0;

			for (const r of rows)
				p += 10 ** (cols.db[c * ROWS + r] / 10);
			if (p > best_p)
			{
				best_p = p;
				best = c;
			}
		}
		const hop = cols.first_hop + best;
		let want = 0;

		for (let h = 0; h < cols.first_hop + cols.n; h++)
		{
			const computed = tier.every === 1 || h === 0
				|| (h + 1) % EVERY_8192 === 0;
			const centre = (h + 1) * HOP - tier.n / 2;

			if (computed && Math.abs(centre - n0)
				< Math.abs((want + 1) * HOP - tier.n / 2 - n0))
				want = h;
		}
		/* 3. the offset from the impulse to the end of its column's hop */
		const late_ms = (((hop + 1) * HOP - n0) / RATE) * 1000;

		t.diagnostic(`${tier.n}-point tier (${tier.lo}-${tier.hi} Hz): ` +
			`impulse at frame ${n0} shows in column ${hop}, whose hop ends ` +
			`${late_ms.toFixed(2)} ms after it; window centre delay ` +
			`${((tier.n / 2 / RATE) * 1000).toFixed(2)} ms`);
		assert.equal(hop, want, `${tier.n}-point tier: column ${hop}`);
	}
});
