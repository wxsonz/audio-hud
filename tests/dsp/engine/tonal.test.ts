// B32, B34, B35: a chord and a key are named only where the sound holds
// notes, and only there does the harmony say where the bar starts. Noise of a
// spectrum set in code holds none, nor do drum loops; a chord of sines does.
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
import { GROOVES, loops_render } from "../../support/necklace_loops.ts";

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

/* of the views from 6 s on of a 24 s loop of `groove` at 100 BPM, how many
 * show a chord (as the page does: a score over 0.6) */
function loop_chords(groove: number, mask: 0 | 1): [number, number]
{
	const { audio } = loops_render({
		groove: GROOVES[groove], bpm: 100, seconds: 24, mask, accent3: 1,
		ghosts: 1 - mask, click: 0.5, seed: 7,
	});
	const late = views(audio).slice(12);

	return [late.filter((s) => s.chord && s.chordScore > 0.6).length,
		late.length];
}

test(
	"B34 When drum loops play alone, then a chord shows in under half of "
	+ "the views; with their band, in 9 of 10",
	() =>
{
	let alone = 0, band = 0, n = 0;

	for (let g = 0; g < GROOVES.length; g++)
	{
		const [with_band, views_n] = loop_chords(g, 1);

		alone += loop_chords(g, 0)[0];
		band += with_band;
		n += views_n;
	}
	assert.ok(alone < 0.5 * n, `drums alone: ${alone} of ${n} views`);
	assert.ok(band >= 0.9 * n, `with the band: ${band} of ${n} views`);
});

/* a 40 s drum loop alone, fed 50 ms at a time: of the views every 0.5 s from
 * 12 s on that show a 16-step necklace, how many start the bar within a
 * quarter of a beat of the loop's beat 1 */
function loop_bar(groove: number, bpm: number): [number, number]
{
	/* 1. the loop and an engine */
	const { audio } = loops_render({
		groove: GROOVES[groove], bpm, seconds: 40, mask: 0, accent3: 1,
		ghosts: 1, click: 0.5, seed: 11,
	});
	const e = engine_create({}), block = RATE / 10, bar = 240 / bpm;
	let ok = 0, n = 0;

	/* 2. each view's bar start against the loop's */
	for (let i = 0; i + block <= audio.length; i += block)
	{
		engine_push(e, audio.subarray(i, i + block));
		const t = (i + block) / 2 / RATE, neck = engine_snapshot(e).neck;

		if (t < 12 || Math.round(t * 20) % 10 || neck?.steps !== 16)
			continue;
		const d = (((neck.sinceBar - t) % bar) + bar) % bar;

		n++;
		ok += Math.min(d, bar - d) <= bar / 16 ? 1 : 0;
	}
	return [ok, n];
}

test(
	"B35 When drum loops play alone, then the bar starts on their beat 1 in "
	+ "at least 45 % of the views: the harmony does not move it",
	() =>
{
	let ok = 0, n = 0;

	for (let g = 0; g < GROOVES.length; g++)
	{
		for (const bpm of [100, 113.4])
		{
			const [right, shown] = loop_bar(g, bpm);

			ok += right;
			n += shown;
		}
	}
	assert.ok(n >= 500, `${n} views show a necklace`);
	assert.ok(ok >= 0.45 * n, `beat 1 right in ${ok} of ${n} views`);
});

test(
	"B34 When no note has sounded for 15 s, then no key is named",
	() =>
{
	/* 8 s of the chord, then 20 s of noise */
	const out = views(concat(tones(C_MAJOR, 8), white(20, 0.1)));

	assert.equal(out[30].key, "C major", "7 s into the noise it stays");
	for (const s of out.slice(46))
		assert.equal(s.key, "", "15 s into the noise");
});
