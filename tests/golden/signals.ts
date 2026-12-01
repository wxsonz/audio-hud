// Synthetic stereo signals (interleaved Float32, 48 kHz) for the goldens.
// Every generator is deterministic: same call, same samples.
export const RATE = 48000;

export function amp(dbfs: number): number
{
	return 10 ** (dbfs / 20);
}

export function sine(
	freq: number, dbfs: number, seconds: number,
	opts: { phase?: number; right?: number } = {}): Float32Array
{
	/* 1. the buffer and the channel gains */
	const n = Math.round(seconds * RATE);
	const out = new Float32Array(n * 2);
	const a = amp(dbfs);
	const phase = opts.phase ?? 0;
	const right = opts.right ?? 1;

	/* 2. one sample per frame, right scaled */
	for (let i = 0; i < n; i++)
	{
		const v = a * Math.sin((2 * Math.PI * freq * i) / RATE + phase);

		out[2 * i] = v;
		out[2 * i + 1] = v * right;
	}
	return out;
}

export function silence(seconds: number): Float32Array
{
	return new Float32Array(Math.round(seconds * RATE) * 2);
}

export function concat(...parts: Float32Array[]): Float32Array
{
	const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
	let at = 0;

	for (const part of parts)
	{
		out.set(part, at);
		at += part.length;
	}
	return out;
}

export function mix(...parts: Float32Array[]): Float32Array
{
	const out = new Float32Array(Math.max(...parts.map((p) => p.length)));

	for (const part of parts)
	{
		for (let i = 0; i < part.length; i++)
			out[i] += part[i];
	}
	return out;
}

/* mulberry32 */
export function rng(seed = 1): () => number
{
	let a = seed >>> 0;

	return () =>
	{
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;

		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/* pink noise (Paul Kellet's refined filter), normalised to `rms` */
export function pink(
	seconds: number, rms: number, seed = 7, decorrelate = false): Float32Array
{
	/* 1. filtered white noise per channel */
	const n = Math.round(seconds * RATE);
	const out = new Float32Array(n * 2);

	for (let ch = 0; ch < 2; ch++)
	{
		const next = rng(decorrelate ? seed + ch : seed);
		let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

		for (let i = 0; i < n; i++)
		{
			const w = next() * 2 - 1;

			b0 = 0.99886 * b0 + w * 0.0555179;
			b1 = 0.99332 * b1 + w * 0.0750759;
			b2 = 0.969 * b2 + w * 0.153852;
			b3 = 0.8665 * b3 + w * 0.3104856;
			b4 = 0.55 * b4 + w * 0.5329522;
			b5 = -0.7616 * b5 - w * 0.016898;
			out[2 * i + ch] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
			b6 = w * 0.115926;
		}
	}
	/* 2. scale to the wanted rms */
	let sum = 0;

	for (let i = 0; i < out.length; i++)
		sum += out[i] * out[i];
	const gain = rms / Math.sqrt(sum / out.length);

	for (let i = 0; i < out.length; i++)
		out[i] *= gain;
	return out;
}

export type t_drum = [number, "kick" | "808" | "snare" | "hat"];

/* drum pattern: [beat position, kind] repeated every `bar` beats */
export function drums(
	bpm: number, seconds: number, pattern: t_drum[], bar = 4): Float32Array
{
	/* 1. the buffer, the beat length and the noise source */
	const n = Math.round(seconds * RATE);
	const out = new Float32Array(n * 2);
	const beat = (60 / bpm) * RATE;
	const next = rng(11);

	/* 2. every pattern event of every bar, mono into both channels */
	for (let b0 = 0; b0 * beat < n; b0 += bar)
	{
		for (const [pos, kind] of pattern)
		{
			const start = Math.round((b0 + pos) * beat);
			let len = 0.03 * RATE;

			if (kind === "808")
				len = 0.5 * RATE;
			else if (kind === "kick")
				len = 0.15 * RATE;
			else if (kind === "snare")
				len = 0.12 * RATE;
			for (let i = 0; i < len && start + i < n; i++)
			{
				const t = i / RATE;
				let v = 0;

				if (kind === "kick")
				{
					const sweep = 50 + 120 * Math.exp(-t * 40);

					v = 0.6 * Math.sin(2 * Math.PI * sweep * t);
					v *= Math.exp(-t * 18);
				}
				else if (kind === "808")
					v = 0.5 * Math.sin(2 * Math.PI * 49 * t)
						* Math.min(1, t / 0.015) * Math.exp(-t * 4);
				else if (kind === "snare")
					v = 0.3 * (next() * 2 - 1) * Math.exp(-t * 30);
				else
					v = 0.06 * (next() * 2 - 1) * Math.exp(-t * 120);
				out[2 * (start + i)] += v;
				out[2 * (start + i) + 1] += v;
			}
		}
	}
	return out;
}

/* chord tones (Hz) with 4 decaying harmonics */
export function tones(
	freqs: number[], seconds: number, level = 0.08): Float32Array
{
	/* 1. four harmonics per tone, each at 1/h of the level */
	const n = Math.round(seconds * RATE);
	const out = new Float32Array(n * 2);

	for (const f of freqs)
	{
		for (let h = 1; h <= 4; h++)
		{
			const a = level / h;

			for (let i = 0; i < n; i++)
			{
				const v = a * Math.sin((2 * Math.PI * f * h * i) / RATE);

				out[2 * i] += v;
				out[2 * i + 1] += v;
			}
		}
	}
	return out;
}

/* a one-pole low-pass and a delay: a stand-in for "after Easy Effects" */
export function filtered_copy(
	pcm: Float32Array, delay_frames: number, gain: number, pole: number):
	Float32Array
{
	/* 1. delay, scale and low-pass each channel */
	const out = new Float32Array(pcm.length);
	let l = 0;
	let r = 0;

	for (let i = delay_frames; i < pcm.length / 2; i++)
	{
		l += (pcm[2 * (i - delay_frames)] * gain - l) * pole;
		r += (pcm[2 * (i - delay_frames) + 1] * gain - r) * pole;
		out[2 * i] = l;
		out[2 * i + 1] = r;
	}
	return out;
}
