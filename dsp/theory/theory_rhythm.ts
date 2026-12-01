// dsp/theory: Euclidean rhythms and the legacy binary names of drum patterns
// on a bar (theory_groove.ts names the necklace now; this stays pinned by the
// theory golden until it is re-recorded).
// Moved from dsp.ts lines 1246-1299.
import { SHAPE_ROWS_16 } from "./theory_groove_table.ts";

/* Euclidean rhythm E(k,n): k hits spread as evenly as possible over n steps
 * (E(3,8) = tresillo) */
export function theory_euclid(k: number, n: number): number[]
{
	const out: number[] = [];

	for (let i = 0; i < n; i++)
	{
		if (Math.floor((i * k) / n) !== Math.floor(((i - 1) * k) / n))
			out.push(i);
	}
	return out;
}

/* overlap of two onset sets, over their union */
function theory_jaccard(a: number[], b: number[]): number
{
	const B = new Set(b);
	let i = 0;

	for (const x of a)
	{
		if (B.has(x))
			i++;
	}
	return i / (a.length + b.length - i || 1);
}

/* the best overlap over every rotation: a shape on a circle, from any start */
function theory_rot_jaccard(a: number[], b: number[], n: number): number
{
	let best = 0;

	for (let r = 0; r < n; r++)
		best = Math.max(best, theory_jaccard(a, b.map((x) => (x + r) % n)));
	return best;
}

function theory_has(a: number[], ...k: number[]): boolean
{
	return k.every((x) => a.includes(x));
}

function theory_has_none(a: number[], ...k: number[]): boolean
{
	return !k.some((x) => a.includes(x));
}

// rotation-free names on a 16-step bar: the shapes of the groove table
const SHAPES = SHAPE_ROWS_16;

/* the kick (layer 0): four on the floor, breakbeat or rock */
function theory_kick_name(a: number[]): string
{
	if (theory_jaccard(a, [0, 4, 8, 12]) >= 0.75)
		return "four on the floor";
	if (theory_has(a, 0, 10) && theory_has_none(a, 4, 8, 12) && a.length <= 4)
		return "breakbeat kick";
	if (theory_has(a, 0, 8) && theory_has_none(a, 4, 12) && a.length <= 4)
		return "rock kick (1 & 3)";
	return "";
}

/* the mid and high layers: backbeat, dembow or half-time snare */
function theory_snare_name(a: number[]): string
{
	// one beat of kick bleed is fine, all four is not
	if (theory_has(a, 4, 12) && !theory_has(a, 0, 8) && a.length <= 4)
		return "backbeat";
	if (theory_jaccard(a, [3, 6, 11, 14]) >= 0.75)
		return "dembow";
	if (theory_has(a, 8) && theory_has_none(a, 0, 4, 12) && a.length <= 2)
		return "half-time snare";
	return "";
}

/* the name of one layer's pattern. Drum layers carry stray onsets (ghost
 * notes, fills, melody leaking into the mid band), so the kit names ask for
 * their defining hits plus at most a couple of extras rather than an exact
 * set. Step 0 of the bar is the kick's strongest step. */
function theory_layer_name(a: number[], b: number, steps: number): string
{
	/* 1. only a 16-step bar with hits is named */
	if (steps !== 16 || !a.length)
		return "";
	/* 2. the kit names of the layer, then the shapes */
	const kit = b === 0 ? theory_kick_name(a) : theory_snare_name(a);

	if (kit)
		return kit;
	if (a.length < 2)
		return "";
	for (const [nm, set] of SHAPES)
	{
		if (theory_rot_jaccard(a, set, 16) >= 0.8)
			return nm;
	}
	return "";
}

/* E(k,n) names of one layer; a layer of even hits also counts as E(k,n/2) */
function theory_euclid_name(a: number[], steps: number): string
{
	const k = a.length;

	if (k < 2 || k > steps / 2)
		return "";
	const half = steps / 2;

	if (a.every((x) => x % 2 === 0)
		&& theory_rot_jaccard(a.map((x) => x / 2), theory_euclid(k, half), half)
			>= 0.99)
		return `E(${k},${half})`;
	if (theory_rot_jaccard(a, theory_euclid(k, steps), steps) >= 0.99)
		return `E(${k},${steps})`;
	return "";
}

function theory_first_set(list: string[]): string
{
	return list.find((x) => x) ?? "";
}

/* the groove the kick and the other layers form together */
function theory_groove(names: string[], eu: string[]): string
{
	/* 1. the named pairs of kick and another layer */
	const up = (nm: string): boolean => names[1] === nm || names[2] === nm;
	const kick = names[0];

	if (kick === "four on the floor" && up("dembow"))
		return "dembow (reggaeton)";
	if (kick === "four on the floor" && up("backbeat"))
		return "four on the floor + backbeat";
	if (kick === "breakbeat kick" && up("backbeat"))
		return "breakbeat";
	if (kick === "rock kick (1 & 3)" && up("backbeat"))
		return "rock / pop beat";
	if (up("half-time snare"))
		return "half-time";
	/* 2. otherwise the first name any layer has */
	return theory_first_set(names) || theory_first_set(eu);
}

/* name each layer's pattern (low/mid/high) and the groove they form. Legacy:
 * the necklace uses theory_name_groove; `euclid` is no longer a necklace
 * field. */
export function theory_name_necklace(active: number[][], steps: number):
	{ names: string[]; euclid: string[]; groove: string }
{
	const names = active.map((a, b) => theory_layer_name(a, b, steps));
	const eu = active.map((a) => theory_euclid_name(a, steps));

	return { names, euclid: eu, groove: theory_groove(names, eu) };
}
