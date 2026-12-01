// B10 of dsp/engine: the quick set of the necklace lab, end to end (15 loops
// of 24 s, about 30 s of compute). Not a *.test.ts, so `npm test` skips it:
//   npm run necklace:quick
// Measured when it was written: step F1 57 %, downbeat 87 %, groove 53 %,
// share 54 %. The old necklace: 51 %, 60 %, 13 %, 8 %. The floors below are
// 3-4 points under the measurement, for another platform's float noise.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loops_scene_name } from "../../support/necklace_loops.ts";
import
{
	necklace_means, necklace_quick_scenes, necklace_run_scene,
} from "../../support/necklace_score.ts";

const pct = (x: number): string => `${Math.round(x * 100)} %`;

test(
	"B10 When the quick set of 15 labelled loops is played, then the groove " +
	"is named right in at least 50 % of the once-a-second views of the last " +
	"12 s and the mean step F1 is at least 54 %",
	() =>
{
	/* 1. every scene, with a line each */
	const scenes = necklace_quick_scenes();
	const results = scenes.map((s) => necklace_run_scene(s));

	scenes.forEach((s, i) =>
	{
		const r = results[i];

		console.log(`${loops_scene_name(s).padEnd(58)} F1 ${pct(r.f1)}`
			+ ` downbeat ${r.rot_ok ? "yes" : "no"} -> ${r.groove}`
			+ ` (${pct(r.groove_share)})`);
	});
	/* 2. the means against the floors */
	const m = necklace_means(results);

	console.log(`quick set: step F1 ${pct(m.f1)}, downbeat ${pct(m.rot)},`
		+ ` groove ${pct(m.groove)}, share ${pct(m.share)}`);
	assert.ok(m.share >= 0.50, `share ${pct(m.share)}`);
	assert.ok(m.groove >= 0.50, `groove ${pct(m.groove)}`);
	assert.ok(m.f1 >= 0.54, `step F1 ${pct(m.f1)}`);
	assert.ok(m.rot >= 0.83, `downbeat ${pct(m.rot)}`);
});
