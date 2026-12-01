// dsp/theory: names for notes, keys, chords, progressions, modes and rhythm
// patterns.
// Moved from dsp.ts lines 47-55 and 1067-1301. Contract: CONTRACT.md.
import type
{
	t_chord_hit, t_mode, t_neck_names, t_prog, t_quality, t_roman,
} from "../../shared/index.ts";

export type t_token = [number, string];

export function theory_note_of(f: number, a4?: number): [string, number]
{
	throw new Error("not built yet");
}

export function theory_camelot(root: number, minor: boolean): string
{
	throw new Error("not built yet");
}

export function theory_best_chord(
	chroma: ArrayLike<number>, key?: [number, boolean]): t_chord_hit
{
	throw new Error("not built yet");
}

export function theory_roman_of(
	key_root: number, minor: boolean, root: number, q: t_quality): t_roman
{
	throw new Error("not built yet");
}

export function theory_parse_roman(r: string): t_token
{
	throw new Error("not built yet");
}

export function theory_match_progression(tokens: t_token[]): t_prog | null
{
	throw new Error("not built yet");
}

export function theory_find_loop(tokens: t_token[]): number
{
	throw new Error("not built yet");
}

export function theory_triad_class(q: t_quality): string
{
	throw new Error("not built yet");
}

export function theory_mode_of(
	profile: ArrayLike<number>, tonic: number, minor_key: boolean): t_mode
{
	throw new Error("not built yet");
}

export function theory_euclid(k: number, n: number): number[]
{
	throw new Error("not built yet");
}

export function theory_name_necklace(
	active: number[][], steps: number): t_neck_names
{
	throw new Error("not built yet");
}

export const PROGRESSIONS: readonly t_prog[] = [];
export const MODES: Record<string, number[]> = {};
