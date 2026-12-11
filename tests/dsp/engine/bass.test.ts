// The bass note by its harmonics, and what it and the power chord template
// do to the chord (B24, B25), and what a bass that stops does (B37), on
// synthetic tones.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { drums, feed, mix } from "../../support/signals.ts";

const RATE = 48000;
/* a plucked string: harmonic h at 1 / h */
const STRING = [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8];
const E1 = 41.2, B1 = 61.74, E2 = 82.41, B2 = 123.47;
const E3 = 164.81, F3_SHARP = 185.0, B3 = 246.94;

/* a tone at `hz` whose harmonic h + 1 has the level `levels[h]` */
function partials(
	hz: number, levels: number[], seconds: number, gain: number,
): Float32Array
{
	/* 1. each harmonic, mono into both channels */
	const n = Math.round(seconds * RATE), out = new Float32Array(2 * n);

	levels.forEach((level, h) =>
	{
		for (let i = 0; i < n; i++)
		{
			const v = gain * level
				* Math.sin((2 * Math.PI * hz * (h + 1) * i) / RATE);

			out[2 * i] += v;
			out[2 * i + 1] += v;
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

test(
	"B24 When a low note's third harmonic is its loudest and kicks play " +
	"on its fundamental, then the bass is that note, at its frequency " +
	"(the old bass was the third harmonic: B for an E)",
	() =>
{
	const kicks = drums(120, 8,
		[[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"]]);

	for (const [hz, name] of [[E1, "E1"], [55, "A1"]] as [number, string][])
	{
		const s = hear(mix(partials(hz, [0.3, 0.6, 1, 0.5], 8, 0.1), kicks));

		assert.equal(s.bass, name);
		assert.ok(Math.abs(s.bassHz - hz) < 0.5, `bassHz ${s.bassHz}`);
	}
	/* a lone tone above the bass range is the harmonic of no bass note */
	for (const hz of [330, 1000])
		assert.equal(hear(partials(hz, [1], 4, 0.1)).bass, "");
});

test(
	"B25 When a root and its fifth play with no third, then the chord is " +
	"the power chord (the old chord was major: the root's fifth harmonic " +
	"is a major third); and when two chords are the same notes, then the " +
	"bass note names the one meant",
	() =>
{
	/* 1. E2 B2 E3 */
	const power = mix(partials(E2, STRING, 6, 0.05),
		partials(B2, STRING, 6, 0.05), partials(E3, STRING, 6, 0.05));

	assert.equal(hear(power).chord, "E5");
	/* 2. E F# B is Esus2 and Bsus4 */
	const notes = mix(partials(E3, STRING, 6, 0.05),
		partials(F3_SHARP, STRING, 6, 0.05), partials(B3, STRING, 6, 0.05));

	assert.equal(hear(mix(notes, partials(E1, STRING, 6, 0.1))).chord,
		"Esus2");
	assert.equal(hear(mix(notes, partials(B1, STRING, 6, 0.1))).chord,
		"Bsus4");
});

test(
	"B37 When the bass note under a chord stops, then within 1.5 s no bass "
	+ "note is shown and the chord is read without it: E G♯ B C♯ over an E "
	+ "reads E, and C♯m7 once the E has stopped",
	() =>
{
	/* 1. 6 s of the four notes over a low E, then 6 s of them alone */
	const upper = [329.63, 415.3, 493.88, 554.37].map((hz) =>
		partials(hz, [1], 12, 0.08));
	const low = partials(E2, [1, 1, 1], 6, 0.08);
	const sig = mix(...upper);

	sig.set(mix(sig.subarray(0, low.length), low));
	/* 2. a view every half second */
	const e = engine_create({}), views: t_stats[] = [];

	for (let i = 0; i + RATE <= sig.length; i += RATE)
	{
		engine_push(e, sig.subarray(i, i + RATE));
		views.push(engine_snapshot(e));
	}
	assert.equal(views[10].chord, "E", "the chord over the E");
	assert.equal(views[10].bass, "E2", "the bass while it sounds");
	for (const s of views.slice(15))
	{
		assert.equal(s.bass, "", "no bass 1.5 s after it stopped");
		assert.ok(Number.isNaN(s.bassHz), "nor its frequency");
		assert.equal(s.chord, "C#m7", "the chord without the E");
	}
});
