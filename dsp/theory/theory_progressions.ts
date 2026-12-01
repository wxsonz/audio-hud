// dsp/theory: named chord progressions, roman numeral parsing, and the match
// of the latest chords against them. Moved from dsp.ts lines 1141-1221.
import type { t_prog } from "../../shared/index.ts";
import { MAJ, NUMS } from "./theory_chords.ts";

/* a chord as [root pitch class, triad class M | m | d | s] */
export type t_token = [number, string];

// patterns in relative-major numerals, so a minor-key song matches the same
// way (i–VI–III–VII = vi–IV–I–V)
export const PROGRESSIONS: readonly t_prog[] = [
	{ name: "Royal Road", jp: "王道進行", pat: "IV V iii vi", loop: true },
	{
		name: "Just the Two of Us", jp: "丸サ進行", pat: "IV III vi", loop: false,
	},
	{ name: "Komuro", jp: "小室進行", pat: "vi IV V I", loop: true },
	{ name: "Canon", jp: "カノン進行", pat: "I V vi iii", loop: false },
	{ name: "Axis (I–V–vi–IV)", jp: "", pat: "I V vi IV", loop: true },
	{ name: "50s / doo-wop", jp: "", pat: "I vi IV V", loop: true },
	{ name: "Andalusian cadence", jp: "", pat: "vi V IV III", loop: false },
	{
		name: "circle of fifths (vi–ii–V–I)", jp: "", pat: "vi ii V I",
		loop: true,
	},
	{ name: "I–vi–ii–V turnaround", jp: "", pat: "I vi ii V", loop: true },
	{ name: "ii–V–I", jp: "ツーファイブ", pat: "ii V I", loop: false },
	{ name: "minor plagal (borrowed iv)", jp: "", pat: "IV iv I", loop: false },
	{ name: "IV–V–vi", jp: "王道進行の変形", pat: "IV V vi", loop: false },
	{ name: "Aeolian loop (i–♭VII–♭VI)", jp: "", pat: "vi V IV", loop: true },
	{ name: "Mixolydian (I–♭VII–IV)", jp: "", pat: "I ♭VII IV", loop: true },
	{ name: "I–IV–V", jp: "", pat: "I IV V", loop: false },
];

/* the accidental of a roman numeral: -1 flat, 1 sharp, 0 none */
function theory_accidental(sign: string): number
{
	if (sign === "♭" || sign === "b")
		return -1;
	if (sign)
		return 1;
	return 0;
}

/* a roman numeral's triad class: d if it has a degree sign, else by case */
function theory_roman_class(numeral: string, degree_sign: string): string
{
	if (degree_sign)
		return "d";
	return numeral === numeral.toUpperCase() ? "M" : "m";
}

/* roman numeral relative to a major tonic → [semitone offset, class] */
export function theory_parse_roman(r: string): t_token
{
	const m = r.match(
		/^([♭b♯#]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|ø)?/);

	if (!m)
		return [-1, ""];
	const deg = NUMS.indexOf(m[2].toUpperCase());
	const acc = theory_accidental(m[1]);

	return [(MAJ[deg] + acc + 12) % 12, theory_roman_class(m[2], m[3])];
}

const PROG_TOK: t_token[][] = PROGRESSIONS.map((p) =>
	p.pat.split(" ").map((r) => theory_parse_roman(r)));

// a sus chord (third missing, usually a held note over it) stands for either
// the major or the minor chord on its root
const TRIAD: Record<string, number[]> = {
	M: [0, 4, 7], m: [0, 3, 7], d: [0, 3, 6], s: [0, 7],
};

function theory_tones(t: t_token): number[]
{
	return (TRIAD[t[1]] ?? []).map((v) => (t[0] + v) % 12);
}

function theory_eq(a: t_token, b: t_token): boolean
{
	if (a[0] !== b[0])
		return false;
	if (a[1] === b[1])
		return true;
	if (a[1] === "s" && b[1] !== "d")
		return true;
	return b[1] === "s" && a[1] !== "d";
}

/* chroma's usual misreads share two of three notes with the real chord
 * (C ↔ Am ↔ Em) */
function theory_near(a: t_token, b: t_token): boolean
{
	const B = theory_tones(b);

	return theory_tones(a).filter((x) => B.includes(x)).length >= 2;
}

/* mismatch of one chord against one pattern step: exact is free, a near
 * chord costs 1, anything else 2 */
function theory_step_cost(a: t_token, b: t_token): number
{
	if (theory_eq(a, b))
		return 0;
	if (theory_near(a, b))
		return 1;
	return 2;
}

/* mismatches of `seq` against pattern `pt` */
function theory_cost(seq: t_token[], pt: t_token[]): number
{
	return seq.reduce((c, t, j) => c + theory_step_cost(t, pt[j]), 0);
}

/* 2 = exact, 1 = near (3+ chords, or a 4-chord pattern with one near
 * chord), 0 = no. A loop matches from any rotation of its pattern. */
function theory_try_at(loop: boolean, pt: t_token[], seq: t_token[]): number
{
	/* 1. the rotations of the pattern a loop may start from */
	const m = pt.length;
	const rots = loop ? m : 1;
	let r = 0;

	/* 2. the best cost over the rotations */
	for (let k = 0; k < rots; k++)
	{
		const rp = pt.map((_, j) => pt[(j + k) % m]);
		const c = theory_cost(seq, rp);

		if (c === 0)
			return 2;
		if (c === 1 && m >= 4)
			r = 1;
	}
	return r;
}

/* the most specific named progression the latest chord changes form (loops
 * match in any rotation). Exact matches win; otherwise one slip is forgiven
 * on patterns of 3+ chords (a stray extra chord, a misread), or on 4-chord
 * patterns one chord read as its relative (C for Am). Those come back with
 * approx: true. */
export function theory_match_progression(tokens: t_token[]): t_prog | null
{
	/* 1. the candidate windows of every pattern, most specific first */
	let best: t_prog | null = null;
	let best_key = -1; // length × 2 + exact

	for (let i = 0; i < PROGRESSIONS.length; i++)
	{
		const p = PROGRESSIONS[i];
		const pt = PROG_TOK[i];
		const m = pt.length;

		if (tokens.length < m)
			continue;
		// the last m chords (loops), or the last m / one back (cadences)
		const wins: t_token[][] = [tokens.slice(-m)];

		if (!p.loop && tokens.length > m)
			wins.push(tokens.slice(-m - 1, -1));
		let hit = 0;
		let span = m;

		for (const w of wins)
			hit = Math.max(hit, theory_try_at(p.loop, pt, w));
		/* 2. one extra chord inside the last m+1: drop each inner position
		 * and retry exactly */
		if (hit < 2 && m >= 3 && tokens.length > m)
		{
			const w = tokens.slice(-m - 1);

			for (let d = 1; d < m && hit < 1; d++)
			{
				const cut = w.filter((_, j) => j !== d);

				if (theory_try_at(p.loop, pt, cut) === 2)
				{
					hit = 1;
					span = m + 1;
				}
			}
		}
		if (!hit)
			continue;
		const key = m * 2 + (hit === 2 ? 1 : 0);

		if (key > best_key)
		{
			best_key = key;
			best = hit === 2 ? p : { ...p, approx: true, span };
		}
	}
	return best;
}

/* period (2 to 4) of a chord cycle that the latest changes have gone round
 * twice, or 0 */
export function theory_find_loop(tokens: t_token[]): number
{
	for (let per = 2; per <= 4; per++)
	{
		if (tokens.length < 2 * per)
			break;
		const t = tokens.slice(-2 * per);
		const repeats = t.every((x, j) => j < per || theory_eq(x, t[j - per]));
		const distinct = new Set(t.slice(0, per).map((x) => x.join())).size
			=== per;

		if (repeats && distinct)
			return per;
	}
	return 0;
}
