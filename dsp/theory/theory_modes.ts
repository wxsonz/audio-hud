// dsp/theory: the modes of a key and which one a track's pitch profile uses.
// Moved from dsp.ts lines 1222-1245.
import type { t_mode } from "../../shared/index.ts";
import { MAJ, MIN } from "./theory_chords.ts";

export const MODES: Record<string, number[]> = {
	"Ionian (major)": MAJ,
	Dorian: [0, 2, 3, 5, 7, 9, 10],
	Phrygian: [0, 1, 3, 5, 7, 8, 10],
	Lydian: [0, 2, 4, 6, 7, 9, 11],
	Mixolydian: [0, 2, 4, 5, 7, 9, 10],
	"Aeolian (natural minor)": MIN,
	"harmonic minor": [0, 2, 3, 5, 7, 8, 11],
	"melodic minor": [0, 2, 3, 5, 7, 9, 11],
};

/* how much the degree at a is used over the one at b: −1…1 */
function theory_more(
	profile: ArrayLike<number>, tonic: number, a: number, b: number): number
{
	const p = (i: number): number => profile[(tonic + i) % 12];

	return (p(a) - p(b)) / (p(a) + p(b) + 1e-9);
}

function theory_named(
	name: string, char: string, charDeg: number[], conf: number): t_mode
{
	return { name, char, charDeg, conf, scale: MODES[name] };
}

/* a major key: the raised 4th (Lydian) or the flat 7th (Mixolydian) */
function theory_major_mode(
	profile: ArrayLike<number>, tonic: number): t_mode
{
	const lyd = theory_more(profile, tonic, 6, 5);
	const mix = theory_more(profile, tonic, 10, 11);

	if (lyd > 0.2 && lyd >= mix)
		return theory_named("Lydian", "raised 4th", [6], lyd);
	if (mix > 0.2)
		return theory_named("Mixolydian", "flat 7th", [10], mix);
	return theory_named("Ionian (major)", "", [], -Math.max(lyd, mix));
}

/* a minor key: the flat 2nd, raised 6th and 7th tell its modes apart */
function theory_minor_mode(
	profile: ArrayLike<number>, tonic: number): t_mode
{
	/* 1. the degrees that tell the minor modes apart */
	const dor = theory_more(profile, tonic, 9, 8);
	const hm = theory_more(profile, tonic, 11, 10);
	const phr = theory_more(profile, tonic, 1, 2);

	/* 2. the first mode whose degree stands out */
	if (phr > 0.2 && dor <= 0)
		return theory_named("Phrygian", "flat 2nd", [1], phr);
	if (dor > 0.2 && hm > 0.2)
		return theory_named(
			"melodic minor", "raised 6th + 7th", [9, 11], Math.min(dor, hm));
	if (dor > 0.2)
		return theory_named("Dorian", "raised 6th", [9], dor);
	if (hm > 0.2)
		return theory_named("harmonic minor", "raised 7th", [11], hm);
	return theory_named(
		"Aeolian (natural minor)", "", [], -Math.max(dor, hm, phr));
}

/* which mode a track's pitch-class profile uses around its tonic, judged by
 * the degrees that tell modes apart */
export function theory_mode_of(
	profile: ArrayLike<number>, tonic: number, minor_key: boolean): t_mode
{
	if (!minor_key)
		return theory_major_mode(profile, tonic);
	return theory_minor_mode(profile, tonic);
}
