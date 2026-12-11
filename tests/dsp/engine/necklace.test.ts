// Tests of the rhythm necklace in dsp/engine (B8, B9, B11, B15, B20, B27, B36,
// B37), on the labelled loops of tests/support. The quick set (B10, and B27
// on it) is necklace_quick.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_reset, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import { GROOVES, loops_render } from "../../support/necklace_loops.ts";
import type { t_scene } from "../../support/necklace_loops.ts";
import
{
	necklace_bar_off, necklace_run_scene,
} from "../../support/necklace_score.ts";
import { concat, drums, mix, silence, tones } from "../../support/signals.ts";
import type { t_drum } from "../../support/signals.ts";

const BREAKBEAT = GROOVES[2];

function scene(mask: 0 | 1 | 2): t_scene
{
	return {
		groove: BREAKBEAT, bpm: 113.4, seconds: 24, mask, accent3: 1,
		ghosts: 0, click: 0, seed: 1,
	};
}

/* the two scenes B8 and B9 both read, played once */
const ALONE = necklace_run_scene(scene(0));
const DENSE = necklace_run_scene(scene(2));

test(
	"B8 When drums play under chords, bass and a melody, then the " +
	"necklace's three layers are the kick, the snare crack and the hats: " +
	"the lit steps match the truth steps and step 0 is the downbeat",
	() =>
{
	assert.ok(DENSE.f1 >= 0.7, `dense mix F1 ${DENSE.f1}`);
	assert.ok(ALONE.f1 >= 0.7, `drums alone F1 ${ALONE.f1}`);
	assert.ok(DENSE.rot_ok && ALONE.rot_ok, "step 0 is not the downbeat");
});

test(
	"B9 When the same loop plays on, then its groove name holds in every " +
	"once-a-second view of the last 12 s",
	() =>
{
	for (const sc of [ALONE, DENSE])
	{
		assert.equal(sc.groove, BREAKBEAT.name);
		assert.equal(sc.groove_share, 1, `share ${sc.groove_share}`);
	}
});

test(
	"B11 When the tempo is unlocked, or the track is reset, then neck is " +
	"null until a tempo locks again, and the ring and the name start over",
	() =>
{
	/* 1. before any audio there is no tempo and no necklace */
	const e = engine_create({});
	const { audio } = loops_render({ ...scene(0), seconds: 16 });

	assert.equal(engine_snapshot(e).neck, null);
	/* 2. a locked loop has one */
	engine_push(e, audio);
	const neck = engine_snapshot(e).neck;

	assert.ok(neck, "no necklace after 16 s of a loop");
	assert.equal(neck.groove, BREAKBEAT.name);
	/* 3. a new track scope starts over */
	engine_reset(e);
	assert.equal(engine_snapshot(e).neck, null);
	engine_push(e, audio);
	assert.equal(engine_snapshot(e).neck?.groove, BREAKBEAT.name);
});

/* the bar start of every once-a-second view after 12 s, in seconds folded
 * onto one bar, and the bar length */
function bar_starts(sc: t_scene): { starts: number[]; bar: number }
{
	/* 1. the audio and a fresh engine */
	const { audio } = loops_render(sc);
	const e = engine_create({});
	const quarter = 48000 * 2 / 4;
	const starts: number[] = [];
	let bar = 0;

	/* 2. fed in quarter seconds, a view at each whole second after 12 s */
	for (let i = 0; i < audio.length; i += quarter)
	{
		engine_push(e, audio.subarray(i, Math.min(audio.length, i + quarter)));
		const t_s = (i + quarter) / (48000 * 2);
		const neck = engine_snapshot(e).neck;

		if (t_s > 12 && Number.isInteger(t_s) && neck)
		{
			bar = neck.barS;
			starts.push((((t_s - neck.sinceBar) % bar) + bar) % bar);
		}
	}
	return { starts, bar };
}

test(
	"B15 When a loop with an accented beat 3, ghost snares and a kick click " +
	"plays on under a mix, then the shown downbeat holds: the bar start of " +
	"every once-a-second view of the last 12 s is within 1.5 steps of the " +
	"first one's (the old necklace moved it by 5 to 8 steps here)",
	() =>
{
	/* 1. a rock beat and a half-time beat the namer reads both ways */
	const hard = { accent3: 1.6, ghosts: 2, click: 0.6, seed: 2 };
	const scenes: t_scene[] = [
		{ ...scene(1), ...hard, groove: GROOVES[1] },
		{ ...scene(2), ...hard, groove: GROOVES[4] },
	];

	for (const sc of scenes)
	{
		/* 2. every view's bar start near the first, around the bar */
		const { starts, bar } = bar_starts(sc);
		const step = bar / 16;

		assert.equal(starts.length, 12);
		for (const s of starts)
		{
			const d = Math.abs(s - starts[0]);
			const moved = Math.min(d, bar - d) / step;

			assert.ok(moved < 1.5, `${sc.groove.name}: the downbeat moved `
				+ `${moved.toFixed(1)} steps`);
		}
	}
});

test(
	"B20 When the drums read the same from beat 1 and from beat 3, then " +
	"beat 1 is the beat the chords change on",
	() =>
{
	/* 1. four on the floor with a backbeat at 120 BPM: the same pattern two
	 * beats later. One chord per 2 s bar */
	const kit: t_drum[] = [0, 1, 2, 3].flatMap((b): t_drum[] => [
		[b, "kick"], [b, "hat"], [b + 0.5, "hat"],
	]).concat([[1, "snare"], [3, "snare"]]);
	const chords = [
		[261.63, 329.63, 392.0], [349.23, 440.0, 523.25],
		[392.0, 493.88, 587.33], [220.0, 261.63, 329.63],
	];
	const bars = 20;

	for (const late_beats of [0, 2])
	{
		/* 2. the chords start `late_beats` into the drums' bar */
		const late_s = late_beats * 0.5, total_s = bars * 2 + late_s;
		const harmony = concat(silence(late_s), ...Array.from(
			{ length: bars }, (_, i) => tones(chords[i % 4], 2)));
		const pcm = mix(drums(120, total_s, kit), harmony);
		const e = engine_create({});

		for (let i = 0; i < pcm.length; i += 8192)
			engine_push(e, pcm.subarray(i, i + 8192));
		/* 3. the shown bar starts where the chords change */
		const neck = engine_snapshot(e).neck;

		assert.ok(neck, "a necklace is shown");
		const want = (total_s - late_s) % 2;
		const d = Math.abs(neck.sinceBar - want) % 2;
		const off_beats = Math.min(d, 2 - d) / 0.5;

		assert.ok(off_beats < 0.5, `chords ${late_beats} beats late: beat 1 `
			+ `is ${off_beats.toFixed(2)} beats from the chord change`);
	}
});

test(
	"B27 When the kick and snare of a bar sit an eighth off the beat, under " +
	"louder hits on every beat, then the bar starts on a beat: in every " +
	"once-a-second view of the last 12 s the necklace's bar start is within " +
	"an eighth of a beat of the tempo's beat (the old necklace started the " +
	"bar on the off-beat here, half a beat from it)",
	() =>
{
	/* 1. a rock beat moved an eighth late (kicks on the and of 1 and 3,
	 * snares on the and of 2 and 4) under snares on the beats at 1.5 */
	const late: t_drum[] = [
		[0.5, "kick"], [2.5, "kick"], [1.5, "snare"], [3.5, "snare"],
	];
	const beats: t_drum[] = [0, 1, 2, 3].map((b): t_drum => [b, "snare"]);
	const pcm = mix(drums(120, 20, late),
		drums(120, 20, beats).map((x) => x * 1.5));
	const e = engine_create({});
	const quarter = 48000 * 2 / 4;
	let worst = 0;

	/* 2. fed in quarter seconds, a view at each whole second after 8 s */
	for (let i = 0; i < pcm.length; i += quarter)
	{
		engine_push(e, pcm.subarray(i, i + quarter));
		const t_s = (i + quarter) / (48000 * 2);

		if (t_s > 8 && Number.isInteger(t_s))
			worst = Math.max(worst, necklace_bar_off(e));
	}
	assert.ok(worst <= 0.125, `the bar starts ${worst.toFixed(2)} beats `
		+ "from the beat");
	/* 3. the breakbeats of B8 and B9, alone and in a dense mix */
	for (const sc of [ALONE, DENSE])
		assert.ok(sc.bar_off <= 0.125, `breakbeat: the bar starts `
			+ `${sc.bar_off.toFixed(2)} beats from the beat`);
});

/* the eighths the high layer lights at the end of 24 s of the rock beat (a
 * hat on every eighth), read from the necklace's own beat 1 or beat 3 */
function hat_eighths(mask: 0 | 1, hard: boolean): number
{
	const { audio } = loops_render({
		groove: GROOVES[1], bpm: 113.4, seconds: 24, mask,
		accent3: hard ? 1.6 : 1, ghosts: hard ? 2 : 0, click: hard ? 0.6 : 0,
		seed: hard ? 2 : 1,
	});
	const e = engine_create({});

	for (let i = 0; i < audio.length; i += 24000)
		engine_push(e, audio.subarray(i, Math.min(audio.length, i + 24000)));
	const lit = engine_snapshot(e).neck?.active[2] ?? [];

	return lit.filter((k) => k % 2 === 0).length;
}

test(
	"B36 When a hat plays on every eighth, then the high layer lights at "
	+ "least 6 of the 8 on drums alone and 5 under a mix: the hats between "
	+ "the accents count",
	() =>
{
	const alone = hat_eighths(0, false), under = hat_eighths(1, true);

	assert.ok(alone >= 6, `drums alone: ${alone} of 8 (4 before)`);
	assert.ok(under >= 5, `under a mix: ${under} of 8 (2 before)`);
});

test(
	"B37 When a kick on every beat and a snare on beats 2 and 4 play under "
	+ "one held chord, then the snare layer lights steps 4 and 12: the gap "
	+ "between two drum hits is not a bass note that changes",
	() =>
{
	/* 1. 12 s at 120 BPM under a C major triad that never changes */
	const beat: t_drum[] = [
		[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"],
		[1, "snare"], [3, "snare"],
		...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((p) => [p, "hat"] as t_drum),
	];
	const sig = mix(drums(120, 12, beat),
		tones([261.63, 329.63, 392.0], 12, 0.05));
	const e = engine_create({});

	/* 2. the snare's steps at the end (0 and 8 before: the bar started on
	 * the snare) */
	for (let i = 0; i < sig.length; i += 24000)
		engine_push(e, sig.subarray(i, Math.min(sig.length, i + 24000)));
	assert.deepEqual(engine_snapshot(e).neck?.active[1], [4, 12]);
});
