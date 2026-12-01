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
