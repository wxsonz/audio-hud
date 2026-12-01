// The Easy Effects transfer curve: A (pre-EE) and B (post-EE) go into rings,
// a GCC-PHAT lag lines them up, and per-band cross and auto spectra give the
// gain and coherence of each band. Moved from dsp.ts (class Transfer).
import { lib_db, lib_ease } from "../../lib/index.ts";
import { FMAX, FMIN, LOG_SPAN, RATE, XF_BANDS } from "../../shared/index.ts";
import { fft_create, fft_inverse, fft_transform } from "../fft/index.ts";
import type { t_fft } from "../fft/index.ts";

/* ring of 2^17 mono values, about 2.7 s; N and HOP of the band analysis; the
 * GCC window and its lag range */
const XF_RING = 1 << 17;
const XF_MASK = XF_RING - 1;
const XF_N = 4096;
const XF_HOP = 2048;
const GCC_W = 16384;
const GCC_N = 32768;
const GCC_MAX = 4096;

export type t_transfer =
{
	a: Float32Array;
	b: Float32Array;
	a_n: number;
	b_n: number;
	/* index in A of B's first value; NaN until B has started */
	coarse: number;
	lag: number;
	have_lag: boolean;
	last_gcc: number;
	next_b: number;
	fft: t_fft;
	gcc: t_fft;
	gxx: Float64Array;
	gyy: Float64Array;
	gxr: Float64Array;
	gxi: Float64Array;
	band_of_bin: Int16Array;
};

export type t_transfer_result =
{
	h: Float32Array;
	coh: Float32Array;
	delayMs: number;
};

type t_xf_sums =
{
	xx: Float64Array;
	yy: Float64Array;
	xyr: Float64Array;
	xyi: Float64Array;
};

/* the log band of FFT bin k, -1 at DC and above FMAX */
function transfer_band_of_bin(k: number): number
{
	const df = RATE / XF_N;
	const f = Math.max(k * df, FMIN);

	if (k === 0 || k * df > FMAX)
		return -1;
	return Math.min(XF_BANDS - 1,
		Math.floor((Math.log(f / FMIN) / LOG_SPAN) * XF_BANDS));
}

export function transfer_create(): t_transfer
{
	/* 1. the band of every bin of the band analysis */
	const bins = XF_N / 2 + 1;
	const band_of_bin = new Int16Array(bins);

	for (let k = 0; k < bins; k++)
		band_of_bin[k] = transfer_band_of_bin(k);
	/* 2. empty rings, no lag, nothing started */
	return {
		a: new Float32Array(XF_RING),
		b: new Float32Array(XF_RING),
		a_n: 0,
		b_n: 0,
		coarse: NaN,
		lag: 0,
		have_lag: false,
		last_gcc: -Infinity,
		next_b: 0,
		fft: fft_create(XF_N),
		gcc: fft_create(GCC_N),
		gxx: new Float64Array(XF_BANDS),
		gyy: new Float64Array(XF_BANDS),
		gxr: new Float64Array(XF_BANDS),
		gxi: new Float64Array(XF_BANDS),
		band_of_bin,
	};
}

/* each stereo pair becomes the mean of its two values in the ring; returns
 * the new count */
function transfer_push_ring(
	ring: Float32Array, count: number, pcm: Float32Array): number
{
	let n = count;

	for (let i = 0; i + 1 < pcm.length; i += 2)
	{
		ring[n & XF_MASK] = (pcm[i] + pcm[i + 1]) / 2;
		n += 1;
	}
	return n;
}

export function transfer_push_a(x: t_transfer, pcm: Float32Array): void
{
	x.a_n = transfer_push_ring(x.a, x.a_n, pcm);
}

export function transfer_push_b(x: t_transfer, pcm: Float32Array): void
{
	/* 1. B's first chunk lines up with A's latest chunk; the first lag search
	 * starts from there */
	if (!Number.isFinite(x.coarse))
		x.coarse = x.a_n - (pcm.length >> 1);
	/* 2. the values go into B's ring */
	x.b_n = transfer_push_ring(x.b, x.b_n, pcm);
}

/* GCC-PHAT on the newest GCC_W samples: B(t) ~ A(t - lag). The lag is kept
 * only when its correlation peak is above 0.05. */
function transfer_find_lag(x: t_transfer): void
{
	/* 1. the newest window of B that has A around it */
	const b_end = Math.min(x.b_n, x.a_n - x.coarse) - GCC_MAX;

	if (b_end < GCC_W)
		return;
	const a_end = x.coarse + b_end;
	const re = x.gcc.re, im = x.gcc.im;

	re.fill(0);
	im.fill(0);
	for (let i = 0; i < GCC_W; i++)
	{
		re[i] = x.a[(a_end - GCC_W + i) & XF_MASK];
		im[i] = x.b[(b_end - GCC_W + i) & XF_MASK];
	}
	/* 2. both spectra from one transform, then keep only the phase of
	 * conj(A) * B */
	fft_transform(x.gcc);
	const cr = new Float64Array(GCC_N), ci = new Float64Array(GCC_N);

	for (let k = 0; k < GCC_N; k++)
	{
		const nk = (GCC_N - k) & (GCC_N - 1);
		const xr = (re[k] + re[nk]) / 2, xi = (im[k] - im[nk]) / 2;
		const yr = (im[k] + im[nk]) / 2, yi = (re[nk] - re[k]) / 2;
		const pr = xr * yr + xi * yi, pi = xr * yi - xi * yr;
		const mag = Math.hypot(pr, pi) || 1;

		cr[k] = pr / mag;
		ci[k] = pi / mag;
	}
	/* 3. the lag is the peak of the inverse, within the lag range */
	fft_inverse(x.gcc, cr, ci);
	let best = 0, best_v = -Infinity;

	for (let t = -GCC_MAX; t <= GCC_MAX; t++)
	{
		const v = cr[(t + GCC_N) & (GCC_N - 1)];

		if (v > best_v)
		{
			best_v = v;
			best = t;
		}
	}
	if (best_v > 0.05)
	{
		x.lag = best;
		x.have_lag = true;
	}
}

/* per-band cross and auto spectra of one frame: A from a_start, B from
 * b_start */
function transfer_frame_sums(
	x: t_transfer, a_start: number, b_start: number): t_xf_sums
{
	/* 1. window both streams: A in the real part, B in the imaginary part */
	const f = x.fft, re = f.re, im = f.im, win = f.win;

	for (let i = 0; i < XF_N; i++)
	{
		re[i] = x.a[(a_start + i) & XF_MASK] * win[i];
		im[i] = x.b[(b_start + i) & XF_MASK] * win[i];
	}
	/* 2. one transform, then unpack X (A) and Y (B) per bin */
	fft_transform(f);
	const sums: t_xf_sums = {
		xx: new Float64Array(XF_BANDS),
		yy: new Float64Array(XF_BANDS),
		xyr: new Float64Array(XF_BANDS),
		xyi: new Float64Array(XF_BANDS),
	};

	for (let k = 1; k <= XF_N / 2; k++)
	{
		const band = x.band_of_bin[k];

		if (band < 0)
			continue;
		const nk = (XF_N - k) & (XF_N - 1);
		const xr = (re[k] + re[nk]) / 2, xi = (im[k] - im[nk]) / 2;
		const yr = (im[k] + im[nk]) / 2, yi = (re[nk] - re[k]) / 2;

		sums.xx[band] += xr * xr + xi * xi;
		sums.yy[band] += yr * yr + yi * yi;
		sums.xyr[band] += xr * yr + xi * yi;
		sums.xyi[band] += xr * yi - xi * yr;
	}
	return sums;
}

/* the frame's sums enter the running spectra with weight alpha */
function transfer_smooth(
	x: t_transfer, sums: t_xf_sums, alpha: number): void
{
	for (let i = 0; i < XF_BANDS; i++)
	{
		x.gxx[i] += (sums.xx[i] - x.gxx[i]) * alpha;
		x.gyy[i] += (sums.yy[i] - x.gyy[i]) * alpha;
		x.gxr[i] += (sums.xyr[i] - x.gxr[i]) * alpha;
		x.gxi[i] += (sums.xyi[i] - x.gxi[i]) * alpha;
	}
}

/* gain in dB and coherence 0..1 of each band from the running spectra */
function transfer_estimate(x: t_transfer): t_transfer_result
{
	const h = new Float32Array(XF_BANDS), coh = new Float32Array(XF_BANDS);

	for (let i = 0; i < XF_BANDS; i++)
	{
		const g = Math.hypot(x.gxr[i], x.gxi[i]);

		h[i] = x.gxx[i] > 1e-14 ? lib_db(g / x.gxx[i]) : NaN;
		coh[i] = x.gxx[i] > 1e-14 && x.gyy[i] > 1e-14
			? (g * g) / (x.gxx[i] * x.gyy[i])
			: 0;
	}
	return { h, coh, delayMs: (x.lag / RATE) * 1000 };
}

export function transfer_update(x: t_transfer): t_transfer_result | null
{
	/* 1. nothing to compare until B has started */
	if (!Number.isFinite(x.coarse))
		return null;
	/* 2. the lag is searched when none is known, then at most every 5 s of B */
	if (x.b_n - x.last_gcc >= RATE * 5 || !x.have_lag)
	{
		transfer_find_lag(x);
		x.last_gcc = x.b_n;
	}
	if (!x.have_lag)
		return null;
	/* 3. every hop of B whose frame of A is still in the ring */
	const alpha = lib_ease(XF_HOP / RATE, 2);

	if (x.next_b < x.b_n - XF_RING / 2)
		x.next_b = x.b_n - XF_RING / 2;
	while (x.next_b + XF_N <= x.b_n)
	{
		const b_start = x.next_b;
		const a_start = x.coarse + b_start - x.lag;

		x.next_b += XF_HOP;
		if (a_start + XF_N > x.a_n || a_start < x.a_n - XF_RING)
			continue;
		transfer_smooth(x, transfer_frame_sums(x, a_start, b_start), alpha);
	}
	/* 4. the answer */
	return transfer_estimate(x);
}
