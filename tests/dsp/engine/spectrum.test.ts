// Calibration of the multi-resolution rows, features and stereo. (The transfer
// curve test went with dsp/transfer.)
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_radar, engine_set_align,
	engine_snapshot, engine_take_cols,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import { fft_row_freq, fft_row_of_freq } from "../../../dsp/fft/index.ts";
import { HOP, RATE, ROWS } from "../../../shared/index.ts";
import { lib_pdb } from "../../../lib/index.ts";
import { concat, feed, pink, sine } from "../../support/signals.ts";

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want}`);
}

/* a spectral engine that has heard `sig` */
function run(sig: Float32Array): t_engine
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return e;
}

test("rows conserve power: a -20 dBFS sine sums to -20 dB at its row", () =>
{
	for (const f of [60, 440, 1000, 5000])
	{
		const e = run(sine(f, -20, 2));
		let p = 0, best = 0;

		for (let r = 0; r < ROWS; r++)
		{
			p += 10 ** (e.lastCol[r] / 10);
			if (e.lastCol[r] > e.lastCol[best])
				best = r;
		}
		near(lib_pdb(p), -20, 0.6, `total power for ${f} Hz`);
		near(best, fft_row_of_freq(f), 1.5, `peak row for ${f} Hz`);
	}
});

test("pink noise is flat across rows, including the tier seams", () =>
{
	/* 1. the mean level of each octave from 40 Hz to 12 kHz */
	const e = run(pink(20, 0.1));
	const lt = Array.from(e.lt, (p) => lib_pdb(p));
	const oct: number[] = [];

	for (let f = 40; f <= 12000; f *= 2)
	{
		const rows = [...Array(ROWS).keys()].filter(
			(r) => fft_row_freq(r) >= f && fft_row_freq(r) < f * 2);

		oct.push(rows.reduce((s, r) => s + lt[r], 0) / rows.length);
	}
	const m = oct.reduce((a, b) => a + b) / oct.length;

	for (const [i, v] of oct.entries())
		near(v, m, 1.5, `octave ${40 * 2 ** i} Hz vs mean`);
	/* 2. the seams at 250 Hz and 3 kHz */
	for (const seam of [250, 3000])
	{
		const r = Math.round(fft_row_of_freq(seam));

		near(lt[r + 4] - lt[r - 4], 0, 1.5, `seam ${seam} Hz`);
	}
	/* 3. slope, balance and cutoff */
	const s = engine_snapshot(e);

	near(s.slope, -3, 0.5, "slope (pink = -3 dB/oct per Hz)");
	for (const [i, d] of s.bal.entries())
		near(d, 0, 1.5, `balance band ${i}`);
	assert.ok(s.cutoff > 18000, `full-band pink cutoff ${s.cutoff}`);
});

test("centroid of a sine", () =>
{
	near(engine_snapshot(run(sine(1000, -20, 4))).centroid, 1000, 30,
		"centroid");
});

test("stereo: in phase, anti-phase, and level offset", () =>
{
	const a = engine_snapshot(run(pink(4, 0.1)));

	near(a.side, 0, 0.01, "in-phase side");
	near(a.corr, 1, 0.01, "in-phase corr");
	near(a.monoLoss, 0, 0.1, "mono loss");
	const b = engine_snapshot(run(sine(500, -20, 4, { right: -1 })));

	near(b.side, 1, 0.01, "anti-phase side");
	near(b.corr, -1, 0.01, "anti-phase corr");
	const c = engine_snapshot(run(sine(500, -20, 4, { right: 0.5 })));

	near(c.lr, -6.02, 0.1, "L/R");
});

/* a 2nd-order high-pass, three times: pink noise with its lowest band gone */
function without_lows(sig: Float32Array, hz: number): Float32Array
{
	/* 1. the coefficients (RBJ, Q 0.707) */
	const w = (2 * Math.PI * hz) / 48000, al = Math.sin(w) / Math.SQRT2;
	const c = Math.cos(w), a0 = 1 + al;
	const b = [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0];
	const a = [(-2 * c) / a0, (1 - al) / a0];
	let out = sig;

	/* 2. three passes over each channel */
	for (let pass = 0; pass < 3; pass++)
	{
		const y = new Float32Array(out.length);

		for (let ch = 0; ch < 2; ch++)
		{
			let x1 = 0, x2 = 0, y1 = 0, y2 = 0;

			for (let i = ch; i < out.length; i += 2)
			{
				const v = b[0] * out[i] + b[1] * x1 + b[2] * x2 - a[0] * y1
					- a[1] * y2;

				x2 = x1;
				x1 = out[i];
				y2 = y1;
				y1 = v;
				y[i] = v;
			}
		}
		out = y;
	}
	return out;
}

/* a loud part and a quiet part, 250 ms each, eight times, ending quiet */
function loud_then_quiet(loud: Float32Array, quiet: Float32Array):
	Float32Array
{
	return concat(...Array.from({ length: 8 }, () => [loud, quiet]).flat());
}

test(
	"B17 A band's width is the side share of its energy: a loud mono part " +
	"outweighs a quiet anti-phase part",
	() =>
{
	const s = engine_snapshot(run(loud_then_quiet(
		sine(6000, -10, 0.25), sine(6000, -40, 0.25, { right: -1 }))));

	/* by energy the side share is 0.001; hop by hop it would be about 0.5 */
	near(s.widthBands[3], 0, 0.05, "side share above 4 kHz");
});

test(
	"B18 Centroid and rolloff are those of the smoothed spectrum: a loud " +
	"low part outweighs a quiet high part",
	() =>
{
	const s = engine_snapshot(run(loud_then_quiet(
		sine(200, -10, 0.25), sine(6000, -50, 0.25))));

	/* by energy 201 Hz; the mean of the hops' centroids would be near 3 kHz */
	near(s.centroid, 200, 60, "centroid");
	near(s.rolloff, 200, 60, "rolloff");
});

test(
	"B19 The balance bars are against the median band: pink noise with no " +
	"sub reads 0 from 250 Hz up",
	() =>
{
	const bal = engine_snapshot(run(without_lows(pink(12, 0.1), 75))).bal;

	assert.ok(bal[0] < -15, `sub ${bal[0].toFixed(1)}`);
	for (let b = 2; b < 8; b++)
		near(bal[b], 0, 1, `band ${b}`);
});

/* the column (hop index, by its centre of power) where the rows from lo to
 * hi Hz show a click, of an engine with its tiers aligned or not */
function click_columns(on: boolean, sig: Float32Array): number[]
{
	/* 1. the columns of the engine that heard it */
	const e = engine_create({});

	engine_set_align(e, on);
	feed((p) => engine_push(e, p), sig);
	const cols = engine_take_cols(e)!;

	/* 2. per band of rows: the mean column, weighted by power */
	return [[30, 180], [400, 2000], [5000, 16000]].map(([lo, hi]) =>
	{
		const r0 = Math.ceil(fft_row_of_freq(lo));
		const r1 = Math.floor(fft_row_of_freq(hi));
		let sum = 0, at = 0;

		for (let c = 0; c < cols.n; c++)
		{
			for (let r = r0; r <= r1; r++)
			{
				const p = 10 ** (cols.db[c * ROWS + r] / 10);

				sum += p;
				at += p * (cols.first_hop + c);
			}
		}
		return at / sum;
	});
}

test(
	"B4 When the tiers are aligned, then a click is in one column, give or " +
	"take one, in the lows, the mids and the highs, where the lows show it " +
	"anyway; not aligned its highs lead its lows by 8 columns or more",
	() =>
{
	/* 1. one click 30 hops in, then quiet shorter than the silence gate */
	const sig = new Float32Array(2 * 100 * HOP);

	sig.fill(0.5, 2 * (30 * HOP + 128), 2 * (30 * HOP + 129));
	const [lo, mid, hi] = click_columns(false, sig);
	const [a_lo, a_mid, a_hi] = click_columns(true, sig);

	/* 2. slanted as it comes, upright when aligned, the lows where they
	 * were: about 100 ms after the click */
	assert.ok(lo - hi >= 8 && lo - mid >= 7, `slanted: ${lo} ${mid} ${hi}`);
	near(a_lo, lo, 1e-9, "the lows' column");
	near(a_mid, a_lo, 1, "the mids' column");
	near(a_hi, a_lo, 1, "the highs' column");
	near(((a_lo + 1) * HOP - (30 * HOP + 128)) / RATE, 0.1, 0.01, "delay");
});

test(
	"B4 When the tiers are aligned, then the radar and every number are " +
	"what they are without it: only the column waits",
	() =>
{
	const sig = concat(pink(1.5, 0.1), sine(1000, -20, 0.5));
	const [a, b] = [false, true].map((on) =>
	{
		const e = engine_create({});

		engine_set_align(e, on);
		feed((p) => engine_push(e, p), sig);
		return e;
	});

	assert.deepEqual(engine_snapshot(b), engine_snapshot(a));
	assert.deepEqual(engine_radar(b), engine_radar(a));
	assert.notDeepEqual(engine_take_cols(b)!.db, engine_take_cols(a)!.db);
});
