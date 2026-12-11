// B32: a chord and a key are named only where the sound holds notes. Noise
// of a spectrum set in code holds none; a chord of sines does.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { RATE, concat, mix, tones } from "../../support/signals.ts";
import
{
	noise_shaped, noise_stereo, noise_white,
} from "../../support/noise.ts";

/* C major: C3, C4, E4, G4 */
const C_MAJOR = [130.81, 261.63, 329.63, 392.0];

/* the snapshot after every half second of `sig` */
function views(sig: Float32Array): t_stats[]
{
	const e = engine_create({}), out: t_stats[] = [];

	for (let i = 0; i + RATE <= sig.length; i += RATE)
	{
		engine_push(e, sig.subarray(i, i + RATE));
		out.push(engine_snapshot(e));
	}
	return out;
}

/* `seconds` of white noise, the same in both channels */
function white(seconds: number, rms: number): Float32Array
{
	const x = noise_white(seconds * RATE, rms, 3);

	return noise_stereo(x, x);
}

/* 10.9 s of noise whose power falls as f^-power (1 pink, 2 brown) */
function coloured(power: number): Float32Array
{
	const x = noise_shaped(1 << 19,
		(f) => (f >= 20 ? f ** (-power / 2) : 0), 0.1, 5);

	return noise_stereo(x, x);
}

test(
	"B32 When the sound is white, pink or brown noise, then no chord and "
	+ "no key is named",
	() =>
{
	const kinds: [string, Float32Array][] = [
		["white", white(10, 0.1)], ["pink", coloured(1)],
		["brown", coloured(2)],
	];

	for (const [kind, sig] of kinds)
	{
		views(sig).forEach((s, i) =>
		{
			assert.equal(s.chord, "", `${kind} at ${(i + 1) / 2} s: chord`);
			assert.deepEqual(s.chordTones, [], `${kind}: chord tones`);
			assert.equal(s.key, "", `${kind} at ${(i + 1) / 2} s: key`);
		});
	}
});

test(
	"B32 When a chord plays in noise as loud as itself, then the chord and "
	+ "the key are named",
	() =>
{
	/* the tones are 0.08 a harmonic, the noise 0.1 RMS: about as loud */
	const all = views(mix(tones(C_MAJOR, 8), white(8, 0.1)));

	for (const s of all.slice(4))
	{
		assert.equal(s.chord, "C");
		assert.equal(s.key, "C major");
	}
});

test(
	"B32 When music turns to noise, then the chord goes within 2 s and the "
	+ "key stays; when noise turns to music, a chord is named within 1.5 s",
	() =>
{
	/* 1. 8 s of the chord, then 8 s of noise */
	const out = views(concat(tones(C_MAJOR, 8), white(8, 0.1)));

	assert.equal(out[15].chord, "C", "the chord before the noise");
	for (const s of out.slice(20))
	{
		assert.equal(s.chord, "", "no chord 2 s into the noise");
		assert.equal(s.key, "C major", "the key does not listen to noise");
	}
	/* 2. 8 s of noise, then 6 s of the chord */
	const back = views(concat(white(8, 0.1), tones(C_MAJOR, 6)));

	assert.equal(back[15].chord, "", "no chord in the noise");
	for (const s of back.slice(19))
		assert.equal(s.chord, "C", "the chord 1.5 s into the music");
});
