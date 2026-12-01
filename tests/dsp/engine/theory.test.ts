// Moved from test/theory.test.ts: the two tests that run the engine (the
// theory functions themselves are tested in tests/dsp/theory).
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { concat, drums, feed, tones } from "../../support/signals.ts";
import type { t_drum } from "../../support/signals.ts";

function heard(sig: Float32Array): t_stats
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return engine_snapshot(e);
}

test("a I-V-vi-IV song in C is named as the Axis loop", () =>
{
	const c = [261.63, 329.63, 392.0], g = [196.0, 246.94, 293.66];
	const am = [220.0, 261.63, 329.63], f = [174.61, 220.0, 261.63];
	const s = heard(concat(...Array.from(
		{ length: 4 }, () => [c, g, am, f].map((x) => tones(x, 2))).flat()));
	const romans = s.timeline.map((t) => t.roman).join(" ");

	assert.equal(s.prog?.name, "Axis (I–V–vi–IV)",
		`key ${s.key} timeline ${romans}`);
	assert.ok(s.mode, "mode");
});

test("kick on every beat + backbeat snare reads as four on the floor", () =>
{
	const pat: t_drum[] = [
		[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"],
		[1, "snare"], [3, "snare"],
	];
	const s = heard(drums(120, 24, pat));

	assert.ok(s.neck, "necklace");
	assert.equal(s.neck.names[0], "four on the floor",
		JSON.stringify(s.neck.active));
});
