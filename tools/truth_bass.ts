// Score the engine's bass note and chord root against the isolated bass
// stems that tools/truth_build.ts rendered (bass.f32 beside mix.f32).
//   node tools/truth_bass.ts <set folder>
// The truth is the pitch of the stem alone, read by a method the engine does
// not use (the difference function of YIN on the stem, low-passed and at
// 6 kHz), at the centre of every 8192-point window of the engine. A frame
// counts where the stem sounds and its pitch is clear. One process per song,
// JOBS at a time. Not part of `npm test` (PROOF-9).
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { engine_create, engine_push, engine_snapshot }
	from "../dsp/engine/index.ts";

const RATE = 48000;
const HOP = 512;
const JOBS = 16;
/* the stem is read at RATE / DECIMATE, in windows of WINDOW samples */
const DECIMATE = 8;
const WINDOW = 1024;
/* the pitches looked for, Hz */
const PITCH_LO = 28;
const PITCH_HI = 350;
/* a frame has a clear note when the difference function dips under
 * 1 - CLEAR and the stem's level is over LEVEL */
const CLEAR = 0.9;
const LEVEL = 0.01;
/* the chord is read from a chroma smoothed over 0.4 s: it is compared with
 * the stem CHORD_BACK frames back, where the note held HELD frames */
const CHORD_BACK = 5;
const HELD = 8;

export type t_bass_score =
{
	id: string;
	/* frames with a clear note in the stem */
	frames: number;
	/* how many semitones the engine's bass note is above the stem's */
	bass_off: number[];
	/* frames where the stem holds a note and the engine names a chord */
	held: number;
	/* how many semitones the chord's root is above the held note */
	root_off: number[];
	/* the chord qualities named on those frames */
	quality: Record<string, number>;
};

/* pitch class (0 = C) of a frequency */
function bass_class(hz: number): number
{
	return (((Math.round(12 * Math.log2(hz / 440)) + 9) % 12) + 12) % 12;
}

/* the stem as mono, low-passed at 500 Hz (three one-pole stages), every
 * DECIMATE-th sample */
function bass_low(pcm: Float32Array): Float32Array
{
	const n = pcm.length >> 1, out = new Float32Array(Math.floor(n / DECIMATE));
	const a = 1 - Math.exp((-2 * Math.PI * 500) / RATE);
	let y1 = 0, y2 = 0, y3 = 0;

	for (let i = 0; i < n; i++)
	{
		y1 += a * (0.5 * (pcm[2 * i] + pcm[2 * i + 1]) - y1);
		y2 += a * (y1 - y2);
		y3 += a * (y2 - y3);
		if (i % DECIMATE === 0)
			out[i / DECIMATE] = y3;
	}
	return out;
}

/* The pitch class of the window of `lo` that starts at `start`, or -1 when
 * the stem is quiet there or no pitch is clear: the first dip of YIN's
 * cumulative mean normalised difference under 1 - CLEAR. */
function bass_pitch(lo: Float32Array, start: number): number
{
	/* 1. the window must fit and sound */
	const rate = RATE / DECIMATE;
	const lag_lo = Math.floor(rate / PITCH_HI);
	const lag_hi = Math.ceil(rate / PITCH_LO);
	let power = 0;

	if (start < 0 || start + WINDOW + lag_hi + 1 >= lo.length)
		return -1;
	for (let i = 0; i < WINDOW; i++)
		power += lo[start + i] * lo[start + i];
	if (Math.sqrt(power / WINDOW) < LEVEL)
		return -1;
	/* 2. the difference at every lag, over its running mean */
	const cm = new Float64Array(lag_hi + 2);
	let run = 0;

	for (let lag = 1; lag <= lag_hi + 1; lag++)
	{
		let d = 0;

		for (let i = 0; i < WINDOW; i++)
			d += (lo[start + i] - lo[start + i + lag]) ** 2;
		run += d;
		cm[lag] = (d * lag) / (run || 1);
	}
	/* 3. the first clear dip, placed between lags by a parabola */
	for (let lag = lag_lo; lag <= lag_hi; lag++)
	{
		if (cm[lag] >= 1 - CLEAR || cm[lag] > cm[lag - 1]
			|| cm[lag] > cm[lag + 1])
			continue;
		const den = cm[lag - 1] - 2 * cm[lag] + cm[lag + 1];
		const off = den !== 0
			? (0.5 * (cm[lag - 1] - cm[lag + 1])) / den : 0;

		return bass_class(rate / (lag + off));
	}
	return -1;
}

/* the stem's note at the centre of each of the engine's 8192-point windows
 * (one every 4 hops) */
function bass_truth(dir: string): Int8Array
{
	const raw = readFileSync(join(dir, "bass.f32"));
	const lo = bass_low(new Float32Array(raw.buffer, raw.byteOffset,
		raw.byteLength >> 2));
	const frames = Math.floor((raw.byteLength >> 3) / (4 * HOP));
	const out = new Int8Array(frames);

	for (let j = 0; j < frames; j++)
	{
		const centre = (4 * (j + 1) * HOP - 4096) / DECIMATE;

		out[j] = bass_pitch(lo, Math.floor(centre - WINDOW / 2));
	}
	return out;
}

/* whether the stem holds the note of frame `k` from HELD / 2 frames before
 * to HELD / 2 - 1 after */
function bass_holds(truth: Int8Array, k: number): boolean
{
	if (k < HELD / 2 || k + HELD / 2 > truth.length || truth[k] < 0)
		return false;
	for (let d = -HELD / 2; d < HELD / 2; d++)
	{
		if (truth[k + d] !== truth[k])
			return false;
	}
	return true;
}

function bass_song(dir: string): t_bass_score
{
	/* 1. the truth, the mix and an engine */
	const truth = bass_truth(dir);
	const raw = readFileSync(join(dir, "mix.f32"));
	const pcm = new Float32Array(raw.buffer, raw.byteOffset,
		raw.byteLength >> 2);
	const e = engine_create({});
	const s: t_bass_score = {
		id: dir.split("/").pop() ?? dir, frames: 0,
		bass_off: new Array<number>(12).fill(0), held: 0,
		root_off: new Array<number>(12).fill(0), quality: {},
	};

	/* 2. every 4 hops the engine has a new 8192-point window */
	for (let j = 0; j < truth.length; j++)
	{
		const at = 4 * j * HOP;

		engine_push(e, pcm.subarray(2 * at, 2 * (at + 4 * HOP)));
		const st = engine_snapshot(e), now = truth[j];

		/* 3. the bass note */
		if (now >= 0 && Number.isFinite(st.bassHz))
		{
			s.frames++;
			s.bass_off[(bass_class(st.bassHz) - now + 12) % 12]++;
		}
		/* 4. the chord's root, where the stem held a note */
		const k = j - CHORD_BACK, c = e.chordNow;

		if (!bass_holds(truth, k) || !c || !c.name || !(c.score > 0.6))
			continue;
		s.held++;
		s.root_off[(c.root - truth[k] + 12) % 12]++;
		s.quality[c.q] = (s.quality[c.q] ?? 0) + 1;
	}
	return s;
}

function bass_pct(a: number, b: number): string
{
	return b ? `${((100 * a) / b).toFixed(1)}%` : "-";
}

function bass_totals(all: t_bass_score[]): string
{
	/* 1. sums over the songs */
	const sum = (f: (s: t_bass_score) => number): number =>
		all.reduce((a, s) => a + f(s), 0);
	const frames = sum((s) => s.frames), held = sum((s) => s.held);
	const quality: Record<string, number> = {};

	for (const s of all)
	{
		for (const [q, n] of Object.entries(s.quality))
			quality[q] = (quality[q] ?? 0) + n;
	}
	/* 2. the lines */
	const names = Object.entries(quality).sort((a, b) => b[1] - a[1])
		.map(([q, n]) => `${q} ${bass_pct(n, held)}`).join(", ");

	return [
		`${all.length} songs with a bass stem`,
		`bass note: right in ${bass_pct(sum((s) => s.bass_off[0]), frames)}`
			+ ` of ${frames} frames with a clear note in the stem; a fifth `
			+ `up in ${bass_pct(sum((s) => s.bass_off[7]), frames)}`,
		`chord root: the note the bass holds in `
			+ `${bass_pct(sum((s) => s.root_off[0]), held)} of ${held} `
			+ `frames; a fifth up in `
			+ `${bass_pct(sum((s) => s.root_off[7]), held)}`,
		`chord qualities there: ${names}`,
	].join("\n");
}

function bass_spawn(dir: string): Promise<t_bass_score>
{
	return new Promise((resolve, reject) =>
	{
		execFile(process.execPath,
			["--no-warnings", process.argv[1], "--song", dir],
			{ maxBuffer: 1 << 26 }, (err, out) =>
			{
				if (err)
					reject(err);
				else
					resolve(JSON.parse(out) as t_bass_score);
			});
	});
}

async function bass_main(argv: string[]): Promise<void>
{
	/* 1. one song: print its score as JSON */
	if (argv[0] === "--song")
	{
		process.stdout.write(JSON.stringify(bass_song(argv[1])));
		return;
	}
	/* 2. the set: every song folder with a bass stem, JOBS at a time */
	const root = argv[0];
	const dirs = readdirSync(root).filter((d) =>
		existsSync(join(root, d, "bass.f32"))).sort();
	const all: t_bass_score[] = new Array(dirs.length);
	let next = 0;
	const worker = async (): Promise<void> =>
	{
		while (next < dirs.length)
		{
			const i = next++;

			all[i] = await bass_spawn(join(root, dirs[i]));
		}
	};

	await Promise.all(Array.from({ length: JOBS }, worker));
	/* 3. the totals */
	console.log(bass_totals(all));
}

await bass_main(process.argv.slice(2));
