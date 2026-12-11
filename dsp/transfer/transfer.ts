// The Easy Effects transfer curve: A (pre-EE) and B (post-EE) go into rings, a
// GCC-PHAT lag lines them up, and per-band cross and auto spectra give the gain
// and coherence of each band. Bands too narrow for the short transform (below
// about 300 Hz) are read from a long one.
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
/* a band with fewer than XF_LOW_BINS bins of the short transform reads the
 * long one instead: 5.9 Hz main lobes, every band from 20 Hz has a bin */
const XF_LOW_N = 16384;
const XF_LOW_HOP = 4096;
const XF_LOW_BINS = 3;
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
	next_b_low: number;
	fft: t_fft;
	fft_low: t_fft;
	gcc: t_fft;
	gxx: Float64Array;
	gyy: Float64Array;
	gxr: Float64Array;
	gxi: Float64Array;
	/* the band each bin of the short and of the long transform feeds, -1 for
	 * none: a band is fed by one of the two */
	band_of_bin: Int16Array;
	band_of_bin_low: Int16Array;
	is_low: Uint8Array;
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

/* the log band of bin k of an n-point transform, -1 at DC and above FMAX */
function transfer_band_of_bin(k: number, n: number): number
{
	const df = RATE / n;
	const f = Math.max(k * df, FMIN);

	if (k === 0 || k * df > FMAX)
		return -1;
	return Math.min(XF_BANDS - 1,
		Math.floor((Math.log(f / FMIN) / LOG_SPAN) * XF_BANDS));
}

export function transfer_create(): t_transfer
{
	/* 1. the band of every bin of the short transform; the bands it gives
	 * fewer than XF_LOW_BINS bins are the low ones */
	const band_of_bin = new Int16Array(XF_N / 2 + 1);
	const band_of_bin_low = new Int16Array(XF_LOW_N / 2 + 1);
	const bins_in = new Int32Array(XF_BANDS);
	const is_low = new Uint8Array(XF_BANDS);

	for (let k = 0; k <= XF_N / 2; k++)
	{
		band_of_bin[k] = transfer_band_of_bin(k, XF_N);
		if (band_of_bin[k] >= 0)
			bins_in[band_of_bin[k]]++;
	}
	for (let i = 0; i < XF_BANDS; i++)
		is_low[i] = bins_in[i] < XF_LOW_BINS ? 1 : 0;
	/* 2. each transform feeds its own bands only */
	for (let k = 0; k <= XF_N / 2; k++)
	{
		if (band_of_bin[k] >= 0 && is_low[band_of_bin[k]])
			band_of_bin[k] = -1;
	}
	for (let k = 0; k <= XF_LOW_N / 2; k++)
	{
		const band = transfer_band_of_bin(k, XF_LOW_N);

		band_of_bin_low[k] = band >= 0 && is_low[band] ? band : -1;
	}
	/* 3. empty rings, no lag, nothing started */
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
		next_b_low: 0,
		fft: fft_create(XF_N),
		fft_low: fft_create(XF_LOW_N),
		gcc: fft_create(GCC_N),
		gxx: new Float64Array(XF_BANDS),
		gyy: new Float64Array(XF_BANDS),
		gxr: new Float64Array(XF_BANDS),
		gxi: new Float64Array(XF_BANDS),
		band_of_bin,
		band_of_bin_low,
		is_low,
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

/* per-band cross and auto spectra of one frame of the short or the long
 * transform: A from a_start, B from b_start */
function transfer_frame_sums(
	x: t_transfer, low: boolean, a_start: number, b_start: number): t_xf_sums
{
	/* 1. window both streams: A in the real part, B in the imaginary part */
	const f = low ? x.fft_low : x.fft, n = f.n;
	const band_of_bin = low ? x.band_of_bin_low : x.band_of_bin;
	const re = f.re, im = f.im, win = f.win;

	for (let i = 0; i < n; i++)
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

	for (let k = 1; k <= n / 2; k++)
	{
		const band = band_of_bin[k];

		if (band < 0)
			continue;
		const nk = (n - k) & (n - 1);
		const xr = (re[k] + re[nk]) / 2, xi = (im[k] - im[nk]) / 2;
		const yr = (im[k] + im[nk]) / 2, yi = (re[nk] - re[k]) / 2;

		sums.xx[band] += xr * xr + xi * xi;
		sums.yy[band] += yr * yr + yi * yi;
		sums.xyr[band] += xr * yr + xi * yi;
		sums.xyi[band] += xr * yi - xi * yr;
	}
	return sums;
}

/* the frame's sums enter the running spectra of its own bands (the low ones
 * or the others) with weight alpha */
function transfer_smooth(
	x: t_transfer, sums: t_xf_sums, alpha: number, low: boolean): void
{
	for (let i = 0; i < XF_BANDS; i++)
	{
		if ((x.is_low[i] === 1) !== low)
			continue;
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

/* one frame of B from b_start, and the frame of A that the lag pairs with
 * it, into the running spectra; skipped when A's frame is not in the ring */
function transfer_frame(x: t_transfer, low: boolean, b_start: number): void
{
	const n = low ? XF_LOW_N : XF_N, hop = low ? XF_LOW_HOP : XF_HOP;
	const a_start = x.coarse + b_start - x.lag;

	if (a_start + n > x.a_n || a_start < x.a_n - XF_RING)
		return;
	transfer_smooth(x, transfer_frame_sums(x, low, a_start, b_start),
		lib_ease(hop / RATE, 2), low);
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
	/* 3. every hop of B whose frame of A is still in the ring, for the short
	 * transform and for the long one */
	if (x.next_b < x.b_n - XF_RING / 2)
		x.next_b = x.b_n - XF_RING / 2;
	if (x.next_b_low < x.b_n - XF_RING / 2)
		x.next_b_low = x.b_n - XF_RING / 2;
	while (x.next_b + XF_N <= x.b_n)
	{
		transfer_frame(x, false, x.next_b);
		x.next_b += XF_HOP;
	}
	while (x.next_b_low + XF_LOW_N <= x.b_n)
	{
		transfer_frame(x, true, x.next_b_low);
		x.next_b_low += XF_LOW_HOP;
	}
	/* 4. the answer */
	return transfer_estimate(x);
}
