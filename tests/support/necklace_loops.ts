// Labelled test audio for the rhythm necklace: drum loops (kick, snare, hat
// with realistic spectra) under maskers that make onsets of their own (chord
// changes, a syncopated bass, a vocal-like melody), and the truth steps per
// band. Interleaved stereo Float32 at 48 kHz. Ported from the necklace lab's
// signals.ts; the random draws keep their order, so the audio is the lab's.
import { RATE } from "../../shared/index.ts";

export type t_groove =
{
	name: string;
	kick: number[];
	snare: number[];
	hat: number[];
};

const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];

/* 16 steps per 4/4 bar, step 0 = beat 1. The names are what the necklace
 * calls the groove. */
export const GROOVES: t_groove[] = [
	{
		name: "four on the floor + backbeat", kick: [0, 4, 8, 12],
		snare: [4, 12], hat: [2, 6, 10, 14],
	},
	{ name: "rock / pop beat", kick: [0, 8], snare: [4, 12], hat: EIGHTHS },
	{ name: "breakbeat", kick: [0, 10], snare: [4, 12], hat: EIGHTHS },
	{
		name: "dembow (reggaeton)", kick: [0, 4, 8, 12],
		snare: [3, 6, 11, 14], hat: [],
	},
	{ name: "half-time", kick: [0, 6], snare: [8], hat: EIGHTHS },
];

export type t_scene =
{
	groove: t_groove;
	bpm: number;
	seconds: number;
	/* 0 = drums alone, 1 = a mix, 2 = dense (maskers louder than the drums'
	 * mid band) */
	mask: 0 | 1 | 2;
	/* the kick on beat 3 (step 8) this much louder than on beat 1, when the
	 * groove has one there */
	accent3: number;
	/* random off-pattern snare hits per bar, at a quarter level */
	ghosts: number;
	/* the kick's beater click (2-4 kHz) level, 0 = none */
	click: number;
	seed: number;
};

export type t_rendered =
{
	audio: Float32Array;
	truth: number[][];
	steps: number;
};

export function loops_scene_name(s: t_scene): string
{
	const acc = s.accent3 > 1 ? " acc3" : "";
	const ghost = s.ghosts ? " ghost" : "";
	const click = s.click ? " click" : "";

	return `${s.groove.name} @${s.bpm} mask${s.mask}${acc}${ghost}${click}`;
}

export function loops_rng(seed: number): () => number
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

/* add a mono voice into the stereo buffer at frame `start` */
function loops_add(
	out: Float32Array, start: number,
	voice: (t: number) => number, len_s: number): void
{
	const n = out.length >> 1, len = Math.round(len_s * RATE);

	for (let i = 0; i < len && start + i < n; i++)
	{
		if (start + i < 0)
			continue;
		const v = voice(i / RATE);

		out[2 * (start + i)] += v;
		out[2 * (start + i) + 1] += v;
	}
}

/* noise, high-passed by differencing `order` times (each ~ +6 dB/oct) */
function loops_hp_noise(r: () => number, order: number): () => number
{
	/* 1. one memory per difference */
	const hist = new Float64Array(order + 1);

	return () =>
	{
		/* 2. white noise, differenced `order` times */
		let x = r() * 2 - 1;

		for (let k = 0; k < order; k++)
		{
			const d = x - hist[k];

			hist[k] = x;
			x = d * 0.5;
		}
		return x;
	};
}

/* where a drum goes: the buffer, the frame, the level, the random source */
type t_hit =
{
	out: Float32Array;
	start: number;
	gain: number;
	r: () => number;
};

/* a pitch sweep, plus a beater click when `click` > 0 */
function loops_kick(h: t_hit, click: number): void
{
	const nz = loops_hp_noise(h.r, 2);

	loops_add(h.out, h.start, (t) => h.gain * 0.6
		* Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-t * 35)) * t)
		* Math.exp(-t * 14), 0.25);
	if (click > 0)
		loops_add(h.out, h.start, (t) =>
			h.gain * click * 0.5 * nz() * Math.exp(-t * 700), 0.01);
}

/* a 185 Hz body plus high-passed noise */
function loops_snare(h: t_hit): void
{
	const nz = loops_hp_noise(h.r, 1);

	loops_add(h.out, h.start, (t) =>
		h.gain * 0.25 * Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 28),
		0.15);
	loops_add(h.out, h.start, (t) =>
		h.gain * 0.5 * nz() * Math.exp(-t * 22), 0.2);
}

/* strongly high-passed noise */
function loops_hat(h: t_hit): void
{
	const nz = loops_hp_noise(h.r, 3);

	loops_add(h.out, h.start, (t) =>
		h.gain * 0.35 * nz() * Math.exp(-t * 90), 0.05);
}

/* a harmonic note with a short attack: `h` harmonics falling as 1/k, and an
 * optional vibrato */
type t_note =
{
	f: number;
	len_s: number;
	level: number;
	h: number;
	vib: number;
};

function loops_note(out: Float32Array, start: number, n: t_note): void
{
	loops_add(out, start, (t) =>
	{
		const env = Math.min(1, t / 0.008) * Math.min(1, (n.len_s - t) / 0.03);
		const vib = n.vib
			? (n.vib * Math.sin(2 * Math.PI * 5.5 * t)) / 5.5 : 0;
		const ph = 2 * Math.PI * n.f * t + vib;
		let v = 0;

		for (let k = 1; k <= n.h; k++)
			v += Math.sin(k * ph) / k;
		return n.level * env * v;
	}, n.len_s);
}

const CHORDS = [
	[261.63, 329.63, 392.0], [196.0, 246.94, 293.66],
	[220.0, 261.63, 329.63], [174.61, 220.0, 261.63],
];
const BASS = [65.41, 49.0, 55.0, 43.65];

/* the maskers of one bar: chords change on beats 1 and 3, the bass plays a
 * syncopated eighth figure, the melody plays random sixteenths with jitter */
function loops_maskers(
	out: Float32Array, bar: number, at: (k: number) => number,
	scene: { ml: number; step: number; r: () => number }): void
{
	/* 1. chords and bass */
	const { ml, step, r } = scene;
	const c = CHORDS[bar % 4];

	for (const half of [0, 8])
	{
		for (const f of c)
			loops_note(out, at(half), {
				f, len_s: (8 * step) / RATE, level: 0.05 * ml, h: 5, vib: 0,
			});
	}
	for (const k of [0, 3, 6, 10, 13])
		loops_note(out, at(k), {
			f: BASS[bar % 4] * (r() < 0.3 ? 1.5 : 1),
			len_s: (2.5 * step) / RATE, level: 0.25 * ml, h: 6, vib: 0,
		});
	/* 2. the melody */
	for (let k = 0; k < 16; k += 1 + Math.floor(r() * 3))
	{
		const f = 220 * 2 ** (Math.floor(r() * 12) / 12)
			* (r() < 0.5 ? 1 : 2);
		const jitter = Math.round((r() - 0.5) * 0.03 * RATE);

		loops_note(out, at(k) + jitter, {
			f, len_s: ((1 + Math.floor(r() * 3)) * step) / RATE,
			level: 0.12 * ml, h: 8, vib: 0.4,
		});
	}
}

export function loops_render(s: t_scene): t_rendered
{
	/* 1. the buffer, the step length in frames, the maskers' level */
	const n = Math.round(s.seconds * RATE);
	const out = new Float32Array(n * 2);
	const r = loops_rng(s.seed);
	const step = (60 / s.bpm / 4) * RATE;
	const bars = Math.ceil(n / (16 * step));
	const g = s.groove;
	const ml = [0, 0.3, 0.75][s.mask];

	/* 2. each bar: the drums, the ghost snares, then the maskers */
	for (let b = 0; b < bars; b++)
	{
		const at = (k: number): number => Math.round((b * 16 + k) * step);
		const hit = (k: number, gain: number): t_hit =>
			({ out, start: at(k), gain, r });

		for (const k of g.kick)
			loops_kick(hit(k, k === 8 ? s.accent3 : 1), s.click);
		for (const k of g.snare)
			loops_snare(hit(k, 1));
		for (const k of g.hat)
			loops_hat(hit(k, 1));
		for (let i = 0; i < s.ghosts; i++)
		{
			const k = Math.floor(r() * 16);

			if (!g.snare.includes(k))
				loops_snare(hit(k, 0.25));
		}
		if (ml)
			loops_maskers(out, b, at, { ml, step, r });
	}
	return { audio: out, truth: [g.kick, g.snare, g.hat], steps: 16 };
}
