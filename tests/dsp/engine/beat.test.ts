// The beat grid's long memory, the moment a beat is reported at, the meter
// and the exact tempo (B21-B23, B26, B33), on synthetic drums.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot, engine_tempo_view,
} from "../../../dsp/engine/index.ts";
import { concat, drums, mix, pink } from "../../support/signals.ts";
import type { t_drum } from "../../support/signals.ts";

const RATE = 48000;
const FLOOR: t_drum[] = [[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"]];
const BACKBEAT: t_drum[] = [[1, "snare"], [3, "snare"]];

function hats(positions: number[]): t_drum[]
{
	return positions.map((p) => [p, "hat"] as t_drum);
}

/* `seconds` of kicks at 120 BPM, on the beats at `on` and on the off-beats
 * at `off` times the level of a kick */
function kicks(seconds: number, on: number, off: number): Float32Array
{
	const late = FLOOR.map(([p, k]): t_drum => [p + 0.5, k]);
	const beats = drums(120, seconds, FLOOR).map((x) => x * on);
	const offs = drums(120, seconds, late).map((x) => x * off);

	return mix(beats, offs);
}

/* Plays `sig`, whose beats are every 60 / bpm seconds from 0, in pieces of
 * half a second. Returns the worst distance (ms) of the engine's beat from
 * a true beat over the views from `from_s` on, and the meter at each. */
function listen(
	sig: Float32Array, bpm: number, from_s: number,
): { worst_ms: number; meters: number[] }
{
	/* 1. a view after every half second */
	const e = engine_create({}), period = 60 / bpm, meters: number[] = [];
	let worst_ms = 0;

	for (let i = 0; i < sig.length; i += RATE)
	{
		engine_push(e, sig.subarray(i, i + RATE));
		const t = (i + RATE) / (2 * RATE);

		if (t < from_s)
			continue;
		/* 2. the beat's time, as a distance from the nearest true beat */
		const beat_t = t - engine_tempo_view(e).sinceBeat;
		const d = ((beat_t % period) + period) % period;
		const err_ms = Math.min(d, period - d) * 1000;

		worst_ms = err_ms <= worst_ms ? worst_ms : err_ms;
		meters.push(engine_snapshot(e).meter);
	}
	return { worst_ms, meters };
}

test(
	"B21 When another place of the beat is the louder for a few seconds, " +
	"or as loud all along, or for a minute after an opening that marks " +
	"the beat, then the beat stays where the onsets of the last two " +
	"minutes are strongest (the old beat followed the last 4 s; the old " +
	"memory, 30 s and empty at the lock, showed the off-beat for 2 s after " +
	"the lock and again from 31 s into the minute)",
	() =>
{
	/* 1. 20 s of kicks and snares on the beat, then 6 s of snares on the
	 * off-beat alone */
	const steady = drums(120, 20,
		[...FLOOR, ...BACKBEAT, ...hats([0.5, 1.5, 2.5, 3.5])]);
	const off_beat = drums(120, 6, [
		[0.5, "snare"], [1.5, "snare"], [2.5, "snare"], [3.5, "snare"],
		...hats([0, 1, 2, 3]),
	]);
	const held = listen(concat(steady, off_beat), 120, 23);

	assert.ok(held.worst_ms < 40, `an off-beat break moved the beat `
		+ `${held.worst_ms.toFixed(0)} ms`);
	/* 2. hats swung to two thirds of the beat, as strong as the kicks */
	const swung = listen(drums(120, 20, [
		...FLOOR, ...BACKBEAT, ...hats([0.667, 1.667, 2.667, 3.667]),
	]), 120, 8);

	assert.ok(swung.worst_ms < 40, `swung hats moved the beat `
		+ `${swung.worst_ms.toFixed(0)} ms`);
	/* 3. 6 s of kicks on the beat over off-beat ones at a quarter, then a
	 * minute where the off-beat kicks are the louder (the beat's at 0.7):
	 * right from the first beat shown, 4 s in, to the end */
	const long = listen(concat(kicks(6, 1, 0.25), kicks(60, 0.7, 1)), 120,
		4.5);

	assert.ok(long.worst_ms < 40, `a louder off-beat moved the beat `
		+ `${long.worst_ms.toFixed(0)} ms`);
});

test(
	"B22 When kicks play over a steady bed, as drums do in a mix, then the " +
	"beat is reported at the kick, not at the end of the window that saw " +
	"it (the old beat read 21 ms late here)",
	() =>
{
	const sig = mix(drums(120, 20, FLOOR), pink(20, 0.05));
	const { worst_ms } = listen(sig, 120, 8);

	assert.ok(worst_ms < 14, `the beat is ${worst_ms.toFixed(1)} ms off`);
});

test(
	"B23 When the kick marks every third beat, then the meter is 3, also " +
	"with hats on every beat; a bar of 4 with a dotted pulse stays 4 (the " +
	"old meter read the waltzes as 4 and the dotted pulse as 3)",
	() =>
{
	/* 1. three waltzes */
	const waltzes: [number, t_drum[]][] = [
		[150, [[0, "kick"], [1, "snare"], [2, "snare"], ...hats([0, 1, 2])]],
		[150, [[0, "kick"], ...hats([1, 2])]],
		[120, [
			[0, "kick"], [1, "snare"], [2, "snare"],
			...hats([0, 0.5, 1, 1.5, 2, 2.5]),
		]],
	];

	for (const [bpm, pattern] of waltzes)
	{
		const { meters } = listen(drums(bpm, 30, pattern, 3), bpm, 20);

		assert.ok(meters.every((m) => m === 3),
			`a waltz at ${bpm} read ${meters.join("")}`);
	}
	/* 2. bars of 4: a dotted-quarter pulse over two bars of 3 beats' worth
	 * of the locked tempo, and a tresillo kick */
	const fours: [number, t_drum[], number][] = [
		[120, [
			[0, "kick"], [1.5, "snare"], [3, "kick"], [4.5, "snare"],
			...hats([0, 1.5, 3, 4.5]),
		], 6],
		[120, [
			[0, "kick"], [1.5, "kick"], [3, "kick"], ...BACKBEAT,
			...hats([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]),
		], 4],
	];

	for (const [bpm, pattern, bar] of fours)
	{
		const { meters } = listen(drums(bpm, 30, pattern, bar), bpm, 20);

		assert.ok(meters.every((m) => m === 4),
			`a bar of 4 read ${meters.join("")}`);
	}
});

test(
	"B33 When nine bars of 3 come between bars of 4, then the meter is 3 " +
	"from 18 beats into them to their end and 4 again 5.5 s after (over " +
	"the whole 8 s the run at 136 BPM was never found)",
	() =>
{
	/* 1. seven bars of rock, nine of a waltz, seven of rock: no gap */
	const rock: t_drum[] = [
		[0, "kick"], [2, "kick"], ...BACKBEAT,
		...hats([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]),
	];
	const waltz: t_drum[] = [
		[0, "kick"], [1, "snare"], [2, "snare"],
		...hats([0, 0.5, 1, 1.5, 2, 2.5]),
	];

	for (const bpm of [120, 136, 160])
	{
		const beat = 60 / bpm, from = 28 * beat, to = from + 27 * beat;
		const sig = concat(drums(bpm, from, rock),
			drums(bpm, to - from, waltz, 3), drums(bpm, from, rock));
		const e = engine_create({});

		/* 2. a view every half second: what the meter has to be there */
		for (let i = 0; i + RATE <= sig.length; i += RATE)
		{
			engine_push(e, sig.subarray(i, i + RATE));
			const t = (i + RATE) / 2 / RATE, m = engine_snapshot(e).meter;

			if (t <= from || t >= to + 5.5)
				assert.equal(m, 4, `${bpm} BPM at ${t} s, bars of 4`);
			else if (t >= from + 18 * beat && t <= to)
				assert.equal(m, 3, `${bpm} BPM at ${t} s, bars of 3`);
		}
	}
});

test(
	"B26 When a steady tempo's period is not a whole number of onset " +
	"frames, then bpm is the tempo and the period is within 0.1 % of 60 " +
	"over it after 12 s (the old lock read 185 for 186, 175 for 177 and " +
	"165 for 166, its period 0.5 to 1.2 % off, and 0.35 % off at 113.4)",
	() =>
{
	/* 1. kick, snare and eighth hats; 186 BPM is 30.24 frames a beat */
	const kit: t_drum[] = [
		[0, "kick"], [1, "snare"], [2, "kick"], [3, "snare"],
		...hats([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]),
	];

	for (const bpm of [186, 177, 166, 113.4])
	{
		/* 2. a view after every second from 12 s on */
		const sig = drums(bpm, 14, kit), e = engine_create({});

		for (let i = 0; i < sig.length; i += 2 * RATE)
		{
			engine_push(e, sig.subarray(i, i + 2 * RATE));
			if (i + 2 * RATE < 12 * 2 * RATE)
				continue;
			const off = engine_tempo_view(e).period * bpm / 60 - 1;

			assert.equal(engine_snapshot(e).bpm, Math.round(bpm));
			assert.ok(Math.abs(off) < 0.001, `${bpm} BPM: the period is `
				+ `${(off * 100).toFixed(2)} % off`);
		}
	}
});
