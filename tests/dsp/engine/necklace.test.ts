// Tests of the rhythm necklace in dsp/engine (B8, B9, B11), on the labelled
// loops of tests/support. The quick set (B10) is necklace_quick.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_reset, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import { GROOVES, loops_render } from "../../support/necklace_loops.ts";
import type { t_scene } from "../../support/necklace_loops.ts";
import { necklace_run_scene } from "../../support/necklace_score.ts";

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
