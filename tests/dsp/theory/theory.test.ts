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

test(
	"B12 When two chords are the same notes, or share all but one, then " +
	"the bass note ranks the chord on it first; a chord over another of " +
	"its notes still reads as itself, with its own score",
	() =>
{
	/* 1. E F# B: Esus2 over E, Bsus4 over B */
	const sus = new Array(12).fill(0);

	for (const pc of [4, 6, 11])
		sus[pc] = 1;
	assert.equal(theory_best_chord(sus, undefined, 4).name, "Esus2");
	assert.equal(theory_best_chord(sus, undefined, 11).name, "Bsus4");
	/* 2. E G# B with C# at 0.8: E over E, C#m7 over C# */
	const e_major = new Array(12).fill(0);

	for (const pc of [4, 8, 11])
		e_major[pc] = 1;
	e_major[1] = 0.8;
	assert.equal(theory_best_chord(e_major, undefined, 4).name, "E");
	assert.equal(theory_best_chord(e_major, undefined, 1).name, "C#m7");
	/* 3. C E G over E is C, scored as without a bass */
	const c_major = new Array(12).fill(0);

	for (const pc of [0, 4, 7])
		c_major[pc] = 1;
	const over_e = theory_best_chord(c_major, undefined, 4);

	assert.equal(over_e.name, "C");
	assert.equal(over_e.score, theory_best_chord(c_major).score);
});

test(
	"B13 When a root and its fifth stand alone, with the faint second and " +
	"major third their own harmonics add, then the chord is the power " +
	"chord, numbered with the class of the key's chord on its degree; a " +
	"third at half the root's level still makes a triad",
	() =>
{
	/* 1. E B, with F# at 0.3 and G# at 0.2 */
	const power = new Array(12).fill(0);

	power[4] = 1;
	power[11] = 1;
	power[6] = 0.3;
	power[8] = 0.2;
	const hit = theory_best_chord(power);

	assert.equal(hit.name, "E5");
	assert.equal(hit.q, "5");
	assert.deepEqual(hit.tones, [4, 11]);
	/* 2. in C major it is iii5, in E major I5; outside the key it reads
	 * as a major chord would */
	assert.equal(theory_roman_of(0, false, 4, "5").roman, "iii5");
	assert.equal(theory_roman_of(4, false, 4, "5").roman, "I5");
	assert.equal(theory_roman_of(0, false, 4, "5").kind, "tonic");
	assert.equal(theory_roman_of(0, false, 1, "5").kind,
		theory_roman_of(0, false, 1, "maj").kind);
	/* 3. with a real third it is the triad */
	power[8] = 0.5;
	assert.equal(theory_best_chord(power).name, "E");
	power[8] = 0;
	power[7] = 0.5;
	assert.equal(theory_best_chord(power).name, "Em");
	/* 4. one note alone is no power chord: the fifth has to be there */
	const lone = new Array(12).fill(0);

	lone[4] = 1;
	lone[11] = 0.1;
	assert.notEqual(theory_best_chord(lone).q, "5");
});
