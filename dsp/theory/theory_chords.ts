// dsp/theory: chord templates, the best chord for a chroma, and roman numerals
// of a chord in a key.
import type { t_chord_hit, t_quality, t_roman } from "../../shared/index.ts";
import { NOTES } from "../../shared/index.ts";

/* quality, suffix, intervals, weight: richer chords pay a little, so a plain
 * triad never reads as a 7th by accident */
const CHORD_T: [t_quality, string, number[], number][] = [
	["maj", "", [0, 4, 7], 1], ["min", "m", [0, 3, 7], 1],
	["7", "7", [0, 4, 7, 10], 0.97], ["maj7", "maj7", [0, 4, 7, 11], 0.97],
	["m7", "m7", [0, 3, 7, 10], 0.97], ["m7b5", "m7♭5", [0, 3, 6, 10], 0.94],
	["dim", "dim", [0, 3, 6], 0.93], ["sus4", "sus4", [0, 5, 7], 0.93],
	["sus2", "sus2", [0, 2, 7], 0.93], ["aug", "aug", [0, 4, 8], 0.9],
	/* the power chord: root and fifth, no third (weight: CHORD_TUNE.power) */
	["5", "5", [0, 7], 1],
];

/* Tunables of the chord (FLOW-4).
 * `bass`: a chord whose root is the bass note ranks this many times higher.
 * Two chords can be the same notes (Esus2 and Bsus4) or share all but one
 * (E and C#m): the bass says which is meant. A chord over another of its
 * notes (C over E) still reads as itself, since the E-rooted chords lack a
 * third of their notes. Measured on 39 charted songs where the isolated bass
 * holds a note (docs/TRUTH-SET.md): the chord's root is that note in 53.6 %
 * of the frames without this, 71.8 % with it and the power chord.
 * `power`: the weight of the power chord (root and fifth). The fifth
 * harmonic of a root is its major third, so without this template a power
 * chord reads as major, and so does a minor chord with a quiet third. 0.93
 * is the lowest weight that names a synthetic power chord (8 harmonics at
 * 1/h, and 12 at 1/sqrt(h)) while a major chord with its third at half the
 * level of the root still reads as major. */
export const CHORD_TUNE =
{
	bass: 1.15,
	power: 0.93,
	/* the weaker of the power chord's two notes, against the stronger */
	power_both: 0.25,
} as const;

/* with a key, a borrowed or chromatic chord scores a little less */
const KEY_WEIGHT: ReadonlyMap<string, number> = new Map([
	["chromatic", 0.93], ["borrowed", 0.97],
]);

export const MAJ = [0, 2, 4, 5, 7, 9, 11];
export const MIN = [0, 2, 3, 5, 7, 8, 10];
const TRI_MAJ = "MmmMMmd"; // triad class on each degree
const TRI_MIN = "mdMmmMM";
const FUNC_MAJ = [
	"tonic", "subdominant", "tonic", "subdominant", "dominant", "tonic",
	"dominant",
];
const FUNC_MIN = [
	"tonic", "subdominant", "tonic", "subdominant", "dominant", "subdominant",
	"dominant",
];
export const NUMS = ["I", "II", "III", "IV", "V", "VI", "VII"];
const SUFFIX: Record<t_quality, string> = {
	maj: "", min: "", "7": "7", maj7: "maj7", m7: "7", m7b5: "ø7", dim: "°",
	sus4: "sus4", sus2: "sus2", aug: "+", "5": "5",
};

/* triad class of a chord quality: M, m or d */
export function theory_triad_class(q: t_quality): string
{
	if (q === "dim" || q === "m7b5")
		return "d";
	if (q === "min" || q === "m7")
		return "m";
	return "M";
}

/* a roman numeral in upper case for a major class, lower case otherwise */
export function theory_numeral(deg: number, cls: string): string
{
	if (cls === "M")
		return NUMS[deg];
	return NUMS[deg].toLowerCase();
}

/* the degree of a chord in a key, when its class matches the scale's triad */
function theory_diatonic_degree(minor: boolean, off: number, c: string): number
{
	const d = (minor ? MIN : MAJ).indexOf(off);

	if (d < 0)
		return -1;
	const tri = minor ? TRI_MIN : TRI_MAJ;

	return tri[d] === c ? d : -1;
}

/* the degree of an off-scale note: its flat, or its sharp if no flat fits */
function theory_degree(scale: number[], off: number): [number, string]
{
	const d = scale.indexOf(off);

	if (d >= 0)
		return [d, ""];
	const up = scale.indexOf((off + 1) % 12);

	if (up >= 0)
		return [up, "♭"];
	return [scale.indexOf((off + 11) % 12), "♯"];
}

function theory_norm(list: number[]): number
{
	let sum = 0;

	for (let i = 0; i < 12; i++)
		sum += list[i] * list[i];
	return Math.sqrt(sum) || 1;
}

function theory_sum_tones(chroma: number[], r: number, iv: number[]): number
{
	let x = 0;

	for (const v of iv)
		x += chroma[(r + v) % 12];
	return x;
}

/* a 7th chord counts only when all four notes stand out of the background:
 * a weak root or 7th means it is really the triad inside (Bm, not Gmaj7) */
function theory_stands_out(chroma: number[], r: number, iv: number[]): boolean
{
	/* 1. the power chord needs both its notes: one note alone is no chord */
	if (iv.length === 2)
	{
		const a = chroma[r], b = chroma[(r + iv[1]) % 12];

		return Math.min(a, b) >= CHORD_TUNE.power_both * Math.max(a, b);
	}
	/* 2. triads always pass; a 4-note template needs its notes above the
	 * rest of the chroma */
	if (iv.length !== 4)
		return true;
	const t = iv.map((v) => chroma[(r + v) % 12]);
	const mu = (t[0] + t[1] + t[2] + t[3]) / 4;
	let o = 0;

	for (let i = 0; i < 12; i++)
	{
		if (!iv.some((v) => (r + v) % 12 === i))
			o += chroma[i];
	}
	o /= 8;
	const weak = Math.min(...t) - o < 0.5 * (mu - o);

	return !weak;
}

/* best chord template for a 12-bin chroma (cosine similarity times template
 * weight). With a key (`key` = [root, minor]), chords that belong to it
 * (diatonic, secondary dominants) are preferred a little over borrowed ones,
 * and those over chromatic misreads. */
export function theory_best_chord(
	chroma: ArrayLike<number>, key?: [number, boolean], bass?: number,
): t_chord_hit
{
	/* 1. contrast: in a dense mix every pitch class is somewhat present, so
	 * only what rises above the median counts */
	const med = Array.from(chroma).sort((a, b) => a - b)[6];
	const flat = Array.from(chroma, (x) => Math.max(0, x - med));
	const norm = theory_norm(flat);

	/* 2. every root and template, keep the best: the bass moves a chord up
	 * the ranking, the score it reports stays its own */
	let best: t_chord_hit =
	{
		name: "", score: -1, tones: [], root: 0, q: "maj",
	};
	let best_rank = -1;

	for (let r = 0; r < 12; r++)
	{
		for (const [q, suf, iv, w] of CHORD_T)
		{
			if (!theory_stands_out(flat, r, iv))
				continue;
			const x = theory_sum_tones(flat, r, iv);
			let sc = (x / (Math.sqrt(iv.length) * norm))
				* (q === "5" ? CHORD_TUNE.power : w);

			if (key)
			{
				const kind = theory_roman_of(key[0], key[1], r, q).kind;

				sc *= KEY_WEIGHT.get(kind) ?? 1;
			}
			const rank = r === bass ? sc * CHORD_TUNE.bass : sc;

			if (rank > best_rank)
			{
				best_rank = rank;
				best = {
					name: NOTES[r] + suf, score: sc,
					tones: iv.map((v) => (r + v) % 12), root: r, q,
				};
			}
		}
	}
	return best;
}

/* The triad class a chord reads as in a key: its own, but a power chord has
 * no third and takes the class of the key's triad on its degree (major when
 * that one is diminished or the root is outside the key). */
function theory_class_in_key(
	minor: boolean, off: number, q: t_quality): string
{
	if (q !== "5")
		return theory_triad_class(q);
	const d = (minor ? MIN : MAJ).indexOf(off);
	const tri = minor ? TRI_MIN : TRI_MAJ;

	return d < 0 || tri[d] === "d" ? "M" : tri[d];
}

/* roman numeral of a chord in a key (mode-relative: minor keys read i, ii°,
 * III, iv, v, VI, VII) and its harmonic function */
export function theory_roman_of(
	key_root: number, minor: boolean, root: number, q: t_quality): t_roman
{
	/* 1. the scale degree of the chord and its accidental */
	const scale = minor ? MIN : MAJ;
	const off = (((root - key_root) % 12) + 12) % 12;
	const [deg, acc] = theory_degree(scale, off);
	const c = theory_class_in_key(minor, off, q);
	const roman = acc + theory_numeral(deg, c) + SUFFIX[q];

	/* 2. a diatonic chord has the function of its degree */
	let d = theory_diatonic_degree(minor, off, c);

	if (minor && d < 0 && off === 7 && c === "M")
		d = 4; // harmonic-minor V is still the dominant
	if (d >= 0)
	{
		const f = (minor ? FUNC_MIN : FUNC_MAJ)[d];

		return { roman, func: f, kind: f };
	}
	/* 3. a major or dominant chord a fifth above a diatonic chord is the V
	 * of that chord (secondary dominant) */
	if (c === "M" && q !== "maj7" && q !== "aug")
	{
		const td = scale.indexOf((off + 5) % 12);

		if (td > 0)
		{
			const tri = minor ? TRI_MIN : TRI_MAJ;
			const tn = theory_numeral(td, tri[td]);
			const seventh = q === "7" ? "7" : "";

			return { roman, func: `V${seventh}/${tn}`, kind: "secondary" };
		}
	}
	/* 4. otherwise borrowed from the parallel key, or chromatic */
	if (theory_diatonic_degree(!minor, off, c) >= 0)
	{
		const from = minor ? "major" : "minor";

		return { roman, func: `borrowed from ${from}`, kind: "borrowed" };
	}
	return { roman, func: "chromatic", kind: "chromatic" };
}
