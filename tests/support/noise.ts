// Seeded noise for the reference tests (tests/dsp/*/reference_*.test.ts):
// uniform white noise, and noise of a chosen spectrum built in the frequency
// domain with dsp/fft, so its power spectrum is known exactly.
import { fft_create, fft_inverse } from "../../dsp/fft/index.ts";
import { RATE, rng } from "./signals.ts";

/* n samples of uniform white noise scaled to `rms` (mulberry32, `seed`) */
export function noise_white(n: number, rms: number, seed: number):
	Float64Array
{
	const next = rng(seed), out = new Float64Array(n);

	/* a uniform value on [-1, 1) has rms 1 / sqrt(3) */
	for (let i = 0; i < n; i++)
		out[i] = (next() * 2 - 1) * Math.sqrt(3) * rms;
	return out;
}

/* a standard normal value from two uniform ones (Box-Muller) */
function noise_gauss(next: () => number): number
{
	const u = 1 - next(), v = next();

	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* n samples (a power of 2: one period of a periodic noise) whose amplitude
 * spectrum is amp(f): each bin 1 .. n/2 - 1 gets a complex Gaussian times
 * amp(f), every other bin 0, then the real part of the inverse is scaled to
 * `rms`. The power spectrum is amp(f)^2 in expectation, bin by bin. */
export function noise_shaped(
	n: number, amp: (hz: number) => number, rms: number, seed: number):
	Float64Array
{
	/* 1. one random complex value per positive-frequency bin */
	const f = fft_create(n), next = rng(seed);
	const re = new Float64Array(n), im = new Float64Array(n);

	for (let k = 1; k < n / 2; k++)
	{
		const a = amp((k * RATE) / n);

		re[k] = noise_gauss(next) * a;
		im[k] = noise_gauss(next) * a;
	}
	/* 2. back to time; the real part is a real noise of that spectrum */
	fft_inverse(f, re, im);
	let sum = 0;

	for (let i = 0; i < n; i++)
		sum += re[i] * re[i];
	const gain = rms / Math.sqrt(sum / n);

	for (let i = 0; i < n; i++)
		re[i] *= gain;
	return re;
}

/* two channels into one interleaved stereo signal */
export function noise_stereo(l: ArrayLike<number>, r: ArrayLike<number>):
	Float32Array
{
	const out = new Float32Array(2 * l.length);

	for (let i = 0; i < l.length; i++)
	{
		out[2 * i] = l[i];
		out[2 * i + 1] = r[i];
	}
	return out;
}
