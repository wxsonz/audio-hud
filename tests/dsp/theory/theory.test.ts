// Tests of dsp/theory, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	MODES, theory_best_chord, theory_euclid, theory_find_loop,
	theory_match_progression, theory_mode_of, theory_parse_roman,
	theory_roman_of,
} from "../../../dsp/theory/index.ts";
import { NOTES } from "../../../shared/index.ts";
import { golden_read } from "../../golden/golden.ts";
import { rng } from "../../golden/signals.ts";

/* the chords of a roman numeral pattern, as the matcher reads them */
function tokens_of(pat: string): [number, string][]
{
	return pat.split(" ").map((r) => theory_parse_roman(r));
}

test(
	"B1 When a clean triad on any root is given, then theory_best_chord " +
	"names it and scores above 0.6",
	() =>
{
	const triads: [number[], string][] = [[[0, 4, 7], ""], [[0, 3, 7], "m"]];

	for (let root = 0; root < 12; root++)
	{
		for (const [iv, suf] of triads)
		{
			const chroma = new Array(12).fill(0);

			for (const s of iv)
				chroma[(root + s) % 12] = 1;
			const hit = theory_best_chord(chroma);

			assert.equal(hit.name, NOTES[root] + suf);
			assert.equal(hit.root, root);
			assert.ok(hit.score > 0.6, `score ${hit.score} on root ${root}`);
		}
	}
});

test(
	"B2 When a key is given and a chord has no match in it, then " +
	"theory_roman_of marks it borrowed, secondary or chromatic as before",
	() =>
{
	/* C major: Eb is borrowed from C minor, D is V/V, C# is chromatic */
	assert.deepEqual(theory_roman_of(0, false, 3, "maj"),
		{ roman: "♭III", func: "borrowed from minor", kind: "borrowed" });
	assert.deepEqual(theory_roman_of(0, false, 2, "maj"),
		{ roman: "II", func: "V/V", kind: "secondary" });
	assert.deepEqual(theory_roman_of(0, false, 1, "maj"),
		{ roman: "♭II", func: "chromatic", kind: "chromatic" });
});

test(
	"B3 When tokens spell a named progression, in any rotation for loops, " +
	"then theory_match_progression returns it; a near match is flagged approx",
	() =>
{
	const axis = "Axis (I–V–vi–IV)";

	/* the exact pattern, and each rotation of the loop */
	assert.equal(theory_match_progression(tokens_of("I V vi IV"))?.name, axis);
	for (const pat of ["V vi IV I", "vi IV I V", "IV I V vi"])
	{
		const hit = theory_match_progression(tokens_of(pat));

		assert.equal(hit?.name, axis, pat);
		assert.equal(hit?.approx, undefined, pat);
	}
	/* one chord read as a neighbour (ii for IV shares two notes) is a near
	 * match, flagged approx */
	const near = theory_match_progression(tokens_of("I V vi ii"));

	assert.equal(near?.name, axis);
	assert.equal(near?.approx, true);
});

test(
	"B4 When a 2-4 chord cycle repeated twice is given, then " +
	"theory_find_loop returns its length, else 0",
	() =>
{
	assert.equal(theory_find_loop(tokens_of("I V I V")), 2);
	assert.equal(theory_find_loop(tokens_of("I vi IV I vi IV")), 3);
	assert.equal(theory_find_loop(tokens_of("I V vi IV I V vi IV")), 4);
	/* a cycle played once, and a 5-chord cycle, are not loops here */
	assert.equal(theory_find_loop(tokens_of("I V vi IV")), 0);
	assert.equal(theory_find_loop(tokens_of("I ii iii IV V I ii iii IV V")),
		0);
});

test(
	"B5 When a profile has the colour note of a mode, then theory_mode_of " +
	"names that mode with conf and scale",
	() =>
{
	/* [mode, minor key?, name of its colour quality, degrees it stands on]
	 * for a profile that plays that mode's scale only */
	const cases: [string, boolean, string, number[]][] = [
		["Lydian", false, "raised 4th", [6]],
		["Mixolydian", false, "flat 7th", [10]],
		["Dorian", true, "raised 6th", [9]],
		["Phrygian", true, "flat 2nd", [1]],
		["harmonic minor", true, "raised 7th", [11]],
	];

	for (const [name, minor, char, deg] of cases)
	{
		const tonic = 0;
		const prof = new Array(12).fill(0.02);

		for (const d of MODES[name])
			prof[(tonic + d) % 12] = 0.1 + 0.01 * d;
		const mode = theory_mode_of(prof, tonic, minor);

		assert.equal(mode.name, name);
		assert.equal(mode.char, char);
		assert.deepEqual(mode.charDeg, deg);
		assert.deepEqual(mode.scale, MODES[name]);
		assert.ok(mode.conf > 0.2, `conf ${mode.conf} for ${name}`);
	}
});

test(
	"B6 When k > n or n < 1, then theory_euclid returns the same answer " +
	"the old euclid did (pinned)",
	() =>
{
	/* pinned from the old dsp.ts euclid */
	assert.deepEqual(theory_euclid(5, 3), [0, 1, 2]);
	assert.deepEqual(theory_euclid(7, 4), [0, 1, 2, 3]);
	assert.deepEqual(theory_euclid(2, 1), [0]);
	assert.deepEqual(theory_euclid(1, 1), [0]);
	assert.deepEqual(theory_euclid(3, 0), []);
	assert.deepEqual(theory_euclid(3, -2), []);
});

test(
	"B7 Every answer equals the old dsp.ts one for the seeded inputs of " +
	"tests/golden/theory.test.ts",
	() =>
{
	const qualities = [
		"maj", "min", "7", "maj7", "m7", "m7b5", "dim", "sus4", "sus2", "aug",
	] as const;

	/* the chord detection of the golden, same seed and draw order */
	const next = rng(2026);
	const chords: unknown[] = [];

	for (let i = 0; i < 60; i++)
	{
		const chroma = Array.from({ length: 12 }, () => next() ** 2);
		const key: [number, boolean] | undefined = i % 3 === 0
			? [Math.floor(next() * 12), next() > 0.5] : undefined;

		chords.push({
			chroma, key: key ?? null, hit: theory_best_chord(chroma, key),
		});
	}
	/* then the clean triads on every root */
	for (let root = 0; root < 12; root++)
	{
		const triad = new Array(12).fill(0);

		for (const s of [0, 4, 7])
			triad[(root + s) % 12] = 1;
		chords.push({
			chroma: triad, key: null, hit: theory_best_chord(triad),
		});
	}
	assert.deepEqual(
		JSON.parse(JSON.stringify(chords)), golden_read("theory_best_chord"));

	/* the roman numerals of every key, root and quality */
	const romans: string[] = [];

	for (const minor of [false, true])
	{
		for (let key = 0; key < 12; key++)
		{
			for (let root = 0; root < 12; root++)
			{
				for (const q of qualities)
				{
					const r = theory_roman_of(key, minor, root, q);

					const head = `${key} ${minor} ${root} ${q}`;

					romans.push(`${head} ${r.roman} ${r.func} ${r.kind}`);
				}
			}
		}
	}
	assert.deepEqual(romans, golden_read("theory_roman_of"));
});
