// Moved from test/music.test.ts: tempo, swing, chords, key and tuning on
// synthetic music.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { concat, drums, feed, mix, tones } from "../../support/signals.ts";
import type { t_drum } from "../../support/signals.ts";

/* what the engine reads after hearing `sig` */
function lock(sig: Float32Array): t_stats
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return engine_snapshot(e);
}

const HATS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];

function hats(positions: number[]): t_drum[]
{
	return positions.map((p) => [p, "hat"] as t_drum);
}

test("click track at 128 BPM locks to 128", () =>
{
	const s = lock(drums(128, 20, [
		[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"], ...hats(HATS),
		[1, "snare"], [3, "snare"],
	]));

	assert.ok(Math.abs(s.bpm - 128) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw}`);
});

test("drum and bass at 174 BPM locks to 174", () =>
{
	const s = lock(drums(174, 20, [
		[0, "kick"], [2.5, "kick"], [1, "snare"], [3, "snare"], ...hats(HATS),
	]));

	assert.ok(Math.abs(s.bpm - 174) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw}`);
});

test("soft 808 trap at 150 BPM locks to 150", () =>
{
	const s = lock(drums(150, 24, [
		[0, "808"], [1.5, "808"], [2.5, "808"], [1, "snare"], [3, "snare"],
		...hats(HATS),
	]));

	assert.ok(Math.abs(s.bpm - 150) <= 1,
		`bpm ${s.bpm} raw ${s.bpmRaw} conf ${s.bpmConf}`);
});

test("swing: straight hats read ~50%, triplet-swung hats ~67%", () =>
{
	const base: t_drum[] = [
		[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"],
		[1, "snare"], [3, "snare"],
	];
	const straight = lock(drums(
		120, 20, [...base, ...hats([0.5, 1.5, 2.5, 3.5])]));
	const swung = lock(drums(
		120, 20, [...base, ...hats([0.667, 1.667, 2.667, 3.667])]));

	assert.ok(Math.abs(straight.swing - 50) <= 5,
		`straight swing ${straight.swing}`);
	assert.ok(Math.abs(swung.swing - 67) <= 5, `swung swing ${swung.swing}`);
});

test("C major triad reads as chord C", () =>
{
	assert.equal(lock(tones([261.63, 329.63, 392.0], 6)).chord, "C");
});

test("I-IV-V-I in G major reads as key G major", () =>
{
	const g = [196.0, 246.94, 293.66];
	const c = [261.63, 329.63, 392.0];
	const d = [293.66, 369.99, 440.0];
	const prog = concat(...Array.from(
		{ length: 4 }, () => [g, c, d, g].map((x) => tones(x, 2))).flat());
	const s = lock(prog);

	assert.equal(s.key, "G major", `top: ${JSON.stringify(s.keyTop)}`);
	assert.equal(s.camelot, "9B");
});

test("A440 detuned by +20 cents reads tuning +20", () =>
{
	const up = 2 ** (20 / 1200);
	const s = lock(mix(
		tones([440 * up], 8), tones([554.37 * up], 8)));

	assert.ok(Math.abs(s.tune - 20) <= 3, `tune ${s.tune}`);
});

/* The trap seen on a real hot-jazz/tango track: 3+3+2 sixteenth accents
 * (808 + snare) repeat every 3 sixteenths = 150 BPM, but the eighths
 * underneath (hats on beats and off-beats) belong to 113. */
test("tresillo accents over even eighths at 113 BPM lock to 113", () =>
{
	const pat: t_drum[] = [];

	for (const half of [0, 2])
	{
		for (const p of [0, 0.75, 1.5])
			pat.push([half + p, "808"], [half + p, "snare"]);
	}
	for (let i = 0; i < 8; i++)
		pat.push([i / 2, "hat"]);
	const s = lock(drums(113, 24, pat));

	assert.ok(Math.abs(s.bpm - 113) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw}`);
});
