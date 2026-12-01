// Radix-2 FFT with a Hann window, and the per-bin L/R/M/S power of a stereo
// block. Moved from dsp.ts (class FFT); the arithmetic is unchanged.
import type { t_fft, t_ring } from "./fft_types.ts";

export function fft_create(n: number): t_fft
{
	/* 1. bit-reversal table */
	const half = n >> 1;
	const bits = Math.round(Math.log2(n));
	const rev = new Uint32Array(n);

	for (let i = 0; i < n; i++)
	{
		let r = 0;

		for (let b = 0; b < bits; b++)
			r |= ((i >> b) & 1) << (bits - 1 - b);
		rev[i] = r;
	}
	/* 2. twiddle factors for the butterflies */
	const cos_t = new Float64Array(half);
	const sin_t = new Float64Array(half);

	for (let i = 0; i < half; i++)
	{
		cos_t[i] = Math.cos((2 * Math.PI * i) / n);
		sin_t[i] = -Math.sin((2 * Math.PI * i) / n);
	}
	/* 3. Hann window and buffers; the power arrays have one bin per
	 * frequency from DC to Nyquist */
	const win = new Float64Array(n);

	for (let i = 0; i < n; i++)
		win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
	const h1 = half + 1;

	return {
		n,
		half,
		rev,
		cos_t,
		sin_t,
		win,
		re: new Float64Array(n),
		im: new Float64Array(n),
		pL: new Float64Array(h1),
		pR: new Float64Array(h1),
		pM: new Float64Array(h1),
		pS: new Float64Array(h1),
		pSum: new Float64Array(h1),
	};
}

/* in place on re, im (length n), with f's tables */
function fft_run(f: t_fft, re: Float64Array, im: Float64Array): void
{
	const n = f.n, rev = f.rev, cos_t = f.cos_t, sin_t = f.sin_t;

	/* 1. reorder by bit-reversed index, swapping each pair once */
	for (let i = 0; i < n; i++)
	{
		const j = rev[i];

		if (j > i)
		{
			let t = re[i];

			re[i] = re[j];
			re[j] = t;
			t = im[i];
			im[i] = im[j];
			im[j] = t;
		}
	}
	/* 2. butterflies, block size doubling from 2 to n */
	for (let size = 2; size <= n; size <<= 1)
	{
		const h = size >> 1, step = n / size;

		for (let s = 0; s < n; s += size)
		{
			for (let k = 0; k < h; k++)
			{
				const c = cos_t[k * step], sn = sin_t[k * step];
				const a = s + k, b = a + h;
				const xr = re[b] * c - im[b] * sn;
				const xi = re[b] * sn + im[b] * c;

				re[b] = re[a] - xr;
				im[b] = im[a] - xi;
				re[a] += xr;
				im[a] += xi;
			}
		}
	}
}

export function fft_transform(f: t_fft): void
{
	fft_run(f, f.re, f.im);
}

/* inverse in place (conjugate trick), scaled by 1/n */
export function fft_inverse(
	f: t_fft, re: Float64Array, im: Float64Array): void
{
	/* 1. conjugate, transform, conjugate and scale */
	const n = f.n;

	for (let i = 0; i < n; i++)
		im[i] = -im[i];
	fft_run(f, re, im);
	const s = 1 / n;

	for (let i = 0; i < n; i++)
	{
		re[i] *= s;
		im[i] = -im[i] * s;
	}
}

/* window the n frames before `end` from the two rings, transform, and unpack
 * per-bin L/R/M/S power */
export function fft_analyse(
	f: t_fft, ring: t_ring, end: number, mask: number): void
{
	const n = f.n, win = f.win, re = f.re, im = f.im;

	/* 1. L goes in as the real part, R as the imaginary part */
	for (let i = 0; i < n; i++)
	{
		const j = (end - n + i) & mask;

		re[i] = ring.l[j] * win[i];
		im[i] = ring.r[j] * win[i];
	}
	/* 2. one complex transform carries both channels */
	fft_transform(f);
	/* 3. separate X_L and X_R from Z, then the powers. The norm is for Hann:
	 * coherent gain 1/2, noise bandwidth 1.5 bins, one-sided; so a sine's
	 * main lobe sums to A^2 */
	const norm = 32 / (3 * n * n);

	for (let k = 0; k <= f.half; k++)
	{
		const nk = (n - k) & (n - 1);
		const ar = re[k], ai = im[k], br = re[nk], bi = -im[nk];
		const lr = (ar + br) / 2, li = (ai + bi) / 2;
		const rr = (ai - bi) / 2, ri = (br - ar) / 2;
		const mr = (lr + rr) / 2, mi = (li + ri) / 2;
		const sr = (lr - rr) / 2, si = (li - ri) / 2;
		const pl = (lr * lr + li * li) * norm;
		const pr = (rr * rr + ri * ri) * norm;

		f.pL[k] = pl;
		f.pR[k] = pr;
		f.pM[k] = (mr * mr + mi * mi) * norm;
		f.pS[k] = (sr * sr + si * si) * norm;
		f.pSum[k] = (pl + pr) / 2;
	}
}
