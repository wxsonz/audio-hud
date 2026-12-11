// Rhythm and tuning values against an outside reference: bursts of noise at
// times set in code, so the onsets per second and the place of the off-beat
// are known, and tones a known number of cents from A4 = 440 Hz.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { RATE, feed, rng } from "../../support/signals.ts";

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want.toFixed(3)}`);
}

/* `seconds` of stereo sound with a burst of white noise (30 ms, decaying
 * with a 6 ms time constant, peak `level[i]`) starting at each `times[i]`,
 * over a floor of white noise of peak `floor` */
function bursts(
	times: number[], level: number[], seconds: number, floor: number):
	Float32Array
{
	/* 1. the floor */
	const n = Math.round(seconds * RATE), out = new Float32Array(2 * n);
	const next = rng(7), len = Math.round(0.03 * RATE);

	for (let i = 0; i < n; i++)
		out[2 * i] = out[2 * i + 1] = floor * (next() * 2 - 1);
	/* 2. the bursts */
	times.forEach((t, j) =>
	{
		const at = Math.round(t * RATE);

		for (let i = 0; i < len && at + i < n; i++)
		{
			const v = level[j] * (next() * 2 - 1)
				* Math.exp(-i / (0.006 * RATE));

			out[2 * (at + i)] += v;
			out[2 * (at + i) + 1] += v;
		}
	});
	return out;
}

function hear(sig: Float32Array): t_stats
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return engine_snapshot(e);
}

/* 20 s of bursts, `rate` a second, all as loud */
function steady(rate: number, floor: number): Float32Array
{
	const times: number[] = [];

	for (let t = 0.1; t < 20; t += 1 / rate)
		times.push(t);
	return bursts(times, times.map(() => 0.5), 20, floor);
}

/* 30 s of a beat at `bpm` with a quieter hit at `swing` of the way to the
 * next beat */
function swung(bpm: number, swing: number): Float32Array
{
	const P = 60 / bpm, times: number[] = [], level: number[] = [];

	for (let t = 0.2; t < 30; t += P)
	{
		times.push(t, t + swing * P);
		level.push(0.5, 0.3);
	}
	return bursts(times, level, 30, 0.001);
}

/* 20 s of a C major chord (C3, C4, E4, G4; six harmonics each, falling as
 * 1 / h) tuned `cents` away from A4 = 440 Hz */
function chord(cents: number): Float32Array
{
	const n = 20 * RATE, out = new Float32Array(2 * n);

	/* 1. each note at its equal-tempered frequency, moved by `cents` */
	for (const midi of [48, 60, 64, 67])
	{
		const f0 = 440 * 2 ** ((midi - 69) / 12 + cents / 1200);

		/* 2. its harmonics, the same in both channels */
		for (let h = 1; h <= 6; h++)
		{
			const w = (2 * Math.PI * f0 * h) / RATE;

			for (let i = 0; i < n; i++)
				out[2 * i] = out[2 * i + 1] += (0.05 / h) * Math.sin(w * i);
		}
	}
	return out;
}

test(
	"Onset rate of bursts out of digital silence is the bursts per second",
	() =>
{
	/* onsetRate counts the onsets of the last 4 s, so it moves in steps of
	 * 0.25 and a count over a window whose edge falls on a burst can be
	 * one off: the tolerance is one count, 0.25 per second. Between the
	 * bursts the signal is exactly 0. */
	for (const rate of [1, 2, 3, 4, 6, 8, 10])
		near(hear(steady(rate, 0)).onsetRate, rate, 0.25, `${rate} a second`);
});

test(
	"Onset rate of bursts over a noise floor is the bursts per second",
	() =>
{
	/* the same bursts 34 and 54 dB over a floor of white noise */
	for (const floor of [0.001, 0.01])
	{
		for (const rate of [1, 2, 4, 8])
		{
			near(hear(steady(rate, floor)).onsetRate, rate, 0.25,
				`${rate} a second over ${floor}`);
		}
	}
});

test(
	"The highest onset density of steady bursts is their rate",
	() =>
{
	/* onsetPeak is the most onsets counted in one second: a second holds
	 * `rate` bursts or, when its edge falls on one, one fewer */
	for (const rate of [1, 2, 4, 8])
	{
		const peak = hear(steady(rate, 0.001)).onsetPeak;

		assert.ok(peak === rate || peak === rate - 1, `${rate}: ${peak}`);
	}
});

test(
	"Swing is where the off-beat hit sits between two beats, in percent",
	() =>
{
	/* FIELDS.md: "off-beat position, 50 = straight". A hit placed at 50,
	 * 54, 58, 62, 66.7 (triplet swing) and 72 % of the beat reads that,
	 * within 1.5 points: the onset function has a frame every 10.7 ms,
	 * 1.8 % of a beat at 100 BPM and 2.2 % at 126, and the reading is a
	 * median of the off-beat onsets against a beat placed to half a
	 * frame. */
	for (const bpm of [100, 126])
	{
		for (const swing of [50, 54, 58, 62, 66.7, 72])
		{
			const st = hear(swung(bpm, swing / 100));

			assert.equal(st.bpm, bpm, `tempo of swing ${swing} at ${bpm}`);
			near(st.swing, swing, 1.5, `swing ${swing} at ${bpm} BPM`);
		}
	}
});

test(
	"Tuning of a chord a known number of cents from 440 Hz reads those cents",
	() =>
{
	/* `tune` is the offset of the played notes from equal temperament at
	 * A4 = 440 Hz, `a4` the A4 it implies: 440 * 2^(cents / 1200). The
	 * tolerance is 1 cent (0.25 Hz at A4), a fifth of the 5 cents an ear
	 * tells apart; the offsets cover both signs up to the half semitone
	 * where the nearest note changes. */
	for (const cents of [0, 10, 20, 40, 49, -15, -30])
	{
		const st = hear(chord(cents));

		near(st.tune, cents, 1, `tune at ${cents} cents`);
		near(st.a4, 440 * 2 ** (cents / 1200), 0.3, `A4 at ${cents} cents`);
	}
});
