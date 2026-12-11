// B10 and B27 of dsp/engine: the quick set of the necklace lab, end to end
// (15 loops of 24 s, about 30 s of compute). Not a *.test.ts, so `npm test`
// skips it:
//   npm run necklace:quick
// Measured with the votes and the 8 s memory (2026-12-03): step F1 60 %,
// downbeat 80 %, groove 60 %, share 55 %. Before them: 57 %, 87 %, 53 %, 54 %;
// the old necklace: 51 %, 60 %, 13 %, 8 %. The 3 dembow scenes lock at 152
// BPM, so their downbeat is chance: before, 2 of them landed right by luck;
// every other scene's downbeat is right. The floors below are 3 points under
// the measurement, for another platform's float noise. B27 on the same runs:
// the bar starts on a beat in every scene but the dembow ones (their beat is
// that of the wrong tempo, 151 BPM, and wobbles up to 0.37 beats from the bar).
// The 3 old misses here were the beat's, not the namer's: with the stride
// alone taken back every scene still passes (necklace.test.ts has the one).
// With the high layer lit from 0.4 (B36, 2026-12-12): step F1 65 % (61 %).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loops_scene_name } from "../../support/necklace_loops.ts";
import
{
	necklace_means, necklace_quick_scenes, necklace_run_scene,
} from "../../support/necklace_score.ts";

const pct = (x: number): string => `${Math.round(x * 100)} %`;

/* every scene, played once for both tests */
const SCENES = necklace_quick_scenes();
const RESULTS = SCENES.map((s) => necklace_run_scene(s));

test(
	"B10 When the quick set of 15 labelled loops is played, then the groove " +
	"is named right in at least 52 % of the once-a-second views of the last " +
	"12 s and the mean step F1 is at least 57 %",
	() =>
{
	/* 1. every scene, with a line each */
	SCENES.forEach((s, i) =>
	{
		const r = RESULTS[i];

		console.log(`${loops_scene_name(s).padEnd(58)} F1 ${pct(r.f1)}`
			+ ` downbeat ${r.rot_ok ? "yes" : "no"} -> ${r.groove}`
			+ ` (${pct(r.groove_share)}) bar ${r.bar_off.toFixed(2)} beats`);
	});
	/* 2. the means against the floors */
	const m = necklace_means(RESULTS);

	console.log(`quick set: step F1 ${pct(m.f1)}, downbeat ${pct(m.rot)},`
		+ ` groove ${pct(m.groove)}, share ${pct(m.share)}`);
	assert.ok(m.share >= 0.52, `share ${pct(m.share)}`);
	assert.ok(m.groove >= 0.57, `groove ${pct(m.groove)}`);
	assert.ok(m.f1 >= 0.57, `step F1 ${pct(m.f1)}`);
	assert.ok(m.rot >= 0.77, `downbeat ${pct(m.rot)}`);
});

test(
	"B27 When the quick set is played at the tempo it locks to, then the bar " +
	"starts on a beat: in every once-a-second view of the last 12 s the " +
	"necklace's bar start is within an eighth of a beat of the tempo's beat " +
	"(the old necklace: 0.39, 0.31 and 0.24 beats off in three scenes)",
	() =>
{
	/* 1. every scene the tempo tracker reads right: not the dembow ones */
	const read = SCENES.filter((s) => !s.groove.name.startsWith("dembow"));

	assert.equal(read.length, 12);
	/* 2. the worst view of each */
	SCENES.forEach((s, i) =>
	{
		if (!read.includes(s))
			return;
		const off = RESULTS[i].bar_off;

		assert.ok(off <= 0.125, `${loops_scene_name(s)}: the bar starts `
			+ `${off.toFixed(2)} beats from the beat`);
	});
});
