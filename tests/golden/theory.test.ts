// PROOF-3: the music-theory helpers (dsp/theory) as they answer today.
// Inputs are generated here; answers are compared byte for byte.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { rng } from "./signals.ts";
import * as theory from "./subject_theory.ts";

const qualities = [
	"maj", "min", "7", "maj7", "m7", "m7b5", "dim", "sus4", "sus2", "aug",
] as const;

test("pinned note and key names", () =>
{
	golden_check("theory_names", {
		note_of: [27.5, 55, 261.63, 440, 442, 466.16, 1000, 4186]
			.map((f) => theory.noteOf(f)),
		note_of_a4_432: [432, 440].map((f) => theory.noteOf(f, 432)),
		camelot: Array.from({ length: 24 }, (_, i) =>
			theory.camelot(i % 12, i >= 12)),
		progressions_table: theory.PROGRESSIONS,
		modes_table: theory.MODES,
	});
});

test("pinned chord detection on seeded chroma vectors", () =>
{
	const next = rng(2026);
	const out: unknown[] = [];

	for (let i = 0; i < 60; i++)
	{
		const chroma = Array.from({ length: 12 }, () => next() ** 2);
		const key: [number, boolean] | undefined = i % 3 === 0
			? [Math.floor(next() * 12), next() > 0.5] : undefined;

		const hit = theory.bestChord(chroma, key);

		out.push({ chroma, key: key ?? null, hit });
	}
	/* clean triads and sevenths on every root */
	for (let root = 0; root < 12; root++)
	{
		const triad = new Array(12).fill(0);

		for (const s of [0, 4, 7])
			triad[(root + s) % 12] = 1;
		out.push({ chroma: triad, key: null, hit: theory.bestChord(triad) });
	}
	golden_check("theory_best_chord", out);
});

test("pinned roman numerals for every key, chord root and quality", () =>
{
	const out: string[] = [];

	for (const minor of [false, true])
	{
		for (let key = 0; key < 12; key++)
		{
			for (let root = 0; root < 12; root++)
			{
				for (const q of qualities)
				{
					const r = theory.romanOf(key, minor, root, q);

					const head = `${key} ${minor} ${root} ${q}`;

					out.push(`${head} ${r.roman} ${r.func} ${r.kind}`);
				}
			}
		}
	}
	golden_check("theory_roman_of", out);
});

test("pinned progression matching, loops and roman parsing", () =>
{
	const out: unknown[] = [];

	for (const p of theory.PROGRESSIONS)
	{
		const toks = p.pat.split(" ").map((r) => theory.parseRoman(r));
		const rotated = [...toks.slice(1), toks[0]];
		const extra = [[5, "M"] as [number, string], ...toks];

		out.push({
			pat: p.pat,
			toks,
			exact: theory.matchProgression(toks),
			rotated: theory.matchProgression(rotated),
			with_extra: theory.matchProgression(extra),
			loop: theory.findLoop([...toks, ...toks]),
		});
	}
	const next = rng(77);

	for (let i = 0; i < 40; i++)
	{
		const n = 3 + Math.floor(next() * 6);
		const toks = Array.from({ length: n }, () =>
			[Math.floor(next() * 12), "Mmds"[Math.floor(next() * 4)]] as
				[number, string]);

		out.push({
			toks,
			match: theory.matchProgression(toks),
			loop: theory.findLoop(toks),
		});
	}
	golden_check("theory_progressions", out);
});

test("pinned mode detection for every tonic", () =>
{
	const out: unknown[] = [];

	for (const [name, scale] of Object.entries(theory.MODES))
	{
		for (const minor of [false, true])
		{
			for (const tonic of [0, 3, 7])
			{
				const prof = new Array(12).fill(0.02);

				for (const d of scale)
					prof[(tonic + d) % 12] = 0.1 + 0.01 * d;
				const mode = theory.modeOf(prof, tonic, minor);

				out.push({ name, minor, tonic, mode });
			}
		}
	}
	golden_check("theory_modes", out);
});

test("pinned rhythm necklace naming and euclidean rhythms", () =>
{
	const eu: unknown[] = [];

	for (let n = 3; n <= 16; n++)
	{
		for (let k = 1; k <= n; k++)
			eu.push([k, n, theory.euclid(k, n)]);
	}
	const patterns: number[][][] = [
		[[0, 4, 8, 12], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14]],
		[[0, 3, 6, 10, 12], [4, 12], [2, 6, 10, 14]],
		[[0, 3, 8, 11], [4, 12], []],
		[[0, 6, 12], [2, 10], [0, 4, 8, 12]],
		[[0, 3, 7, 10], [], [1, 5, 9, 13]],
	];
	const named = patterns.map((a) => ({
		active: a, steps: 16, names: theory.nameNecklace(a, 16),
	}));
	const waltz = theory.nameNecklace([[0, 6], [4, 8], [0, 3, 6, 9]], 12);

	golden_check("theory_necklace", { euclid: eu, named, waltz_12: waltz });
});
