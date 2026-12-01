// Log-frequency rows of a spectrogram column: row edges and centres, the
// fractional row of a frequency, the bins that feed each row at one FFT size,
// and the rows in a frequency range. Moved from dsp.ts (rowEdge, rowFreq,
// rowOfFreq, class RowMap, rowsIn).
import { FMIN, LOG_SPAN, RATE, ROWS } from "../../shared/index.ts";
import type { t_row_map } from "./fft_types.ts";

/* Hz of the lower edge of row r (row 0 starts at FMIN) */
export function fft_row_edge(r: number): number
{
	return FMIN * Math.exp((LOG_SPAN * r) / ROWS);
}

/* Hz of the centre of row r */
export function fft_row_freq(r: number): number
{
	return fft_row_edge(r + 0.5);
}

/* fractional row of a frequency; the inverse of fft_row_freq */
export function fft_row_of_freq(f: number): number
{
	return (Math.log(f / FMIN) / LOG_SPAN) * ROWS - 0.5;
}

/* the rows whose centre is in [f0, f1) */
export function fft_rows_in(f0: number, f1: number): number[]
{
	const out: number[] = [];

	for (let r = 0; r < ROWS; r++)
	{
		const f = fft_row_freq(r);

		if (f >= f0 && f < f1)
			out.push(r);
	}
	return out;
}

/* how each row reads one FFT size: a weighted list of bins. Wide rows take
 * the overlap with each bin; a row narrower than a bin interpolates the two
 * bins around its centre. */
export function fft_row_map_create(n: number): t_row_map
{
	/* 1. the bin width and the highest bin */
	const df = RATE / n, half = n / 2;
	const idx: number[] = [], wt: number[] = [];
	const start = new Int32Array(ROWS), len = new Int32Array(ROWS);

	/* 2. the bins of each row */
	for (let r = 0; r < ROWS; r++)
	{
		const lo = fft_row_edge(r) / df, hi = fft_row_edge(r + 1) / df;

		start[r] = idx.length;
		if (hi - lo < 1)
		{
			const c = (lo + hi) / 2;
			const i0 = Math.min(half - 1, Math.floor(c));
			const u = c - i0, w = hi - lo;

			idx.push(i0, i0 + 1);
			wt.push((1 - u) * w, u * w);
		}
		else
		{
			const k0 = Math.max(0, Math.floor(lo + 0.5));
			const k1 = Math.min(half, Math.ceil(hi - 0.5));

			for (let k = k0; k <= k1; k++)
			{
				const ov = Math.min(hi, k + 0.5) - Math.max(lo, k - 0.5);

				if (ov > 0)
				{
					idx.push(k);
					wt.push(ov);
				}
			}
		}
		len[r] = idx.length - start[r];
	}
	/* 3. pack the lists */
	return {
		start,
		len,
		idx: Int32Array.from(idx),
		wt: Float64Array.from(wt),
	};
}
