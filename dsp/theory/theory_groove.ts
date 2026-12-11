// Names the groove of the rhythm necklace by correlating its three layers
// with templates, at every rotation at once. Replaces the binary naming of
// theory_rhythm.ts. Ported from the necklace lab's name.ts (name_groove).
import { GROOVE_TUNE } from "./theory_groove_table.ts";
import
{
	JOINT_ROWS_12, JOINT_ROWS_16, KICK_ROWS_16, SHAPE_ROWS_16, UPPER_ROWS_16,
} from "./theory_groove_table.ts";
import type { t_joint_row } from "./theory_groove_table.ts";
import { theory_euclid } from "./theory_rhythm.ts";

/* what the next call keeps: the groove and the downbeat step it chose */
export type t_name_state = { groove: string; rot: number };

export type t_name_result =
{
	/* low, mid, high: the name of each layer's own pattern, or "" */
	names: string[];
	groove: string;
	/* the step that is the downbeat (bar start) */
	rot: number;
	/* 0..1 cosine of the winner, and its lead over the runner-up */
	score: number;
	margin: number;
	state: t_name_state;
};

type t_vec_row = { name: string; vec: Float64Array };
type t_joint_vec = t_joint_row & { k_vec: Float64Array; u_vec: Float64Array };
type t_cand = { raw: number; eff: number; rot: number; tie: number };

/* unit-length zero-mean vector of a hit set on `steps` */
function theory_template(hits: number[], steps: number): Float64Array
{
	/* 1. the zero-mean indicator */
	const v = new Float64Array(steps).fill(-hits.length / steps);
	let n2 = 0;

	for (const h of hits)
		v[((h % steps) + steps) % steps] += 1;
	/* 2. unit L2 length */
	for (const x of v)
		n2 += x * x;
	const inv = n2 > 0 ? 1 / Math.sqrt(n2) : 0;

	return v.map((x) => x * inv);
}

function theory_joint_vecs(rows: t_joint_row[], steps: number): t_joint_vec[]
{
	return rows.map((row) => ({
		...row,
		k_vec: theory_template(row.kick, steps),
		u_vec: theory_template(row.upper, steps),
	}));
}

function theory_row_vecs(
	rows: [string, number[]][], steps: number): t_vec_row[]
{
	return rows.map(([name, hits]) => ({
		name, vec: theory_template(hits, steps),
	}));
}

/* continuous Euclidean rhythms: E(k, steps/2) on even steps, then the full
 * E(k, steps) that use odd steps */
function theory_euclid_vecs(steps: number): t_vec_row[]
{
	/* 1. even-step patterns */
	const out: t_vec_row[] = [];
	const half = steps / 2;

	for (let k = 2; k <= half / 2; k++)
	{
		const hits = theory_euclid(k, half).map((x) => x * 2);

		out.push({
			name: `E(${k},${half})`, vec: theory_template(hits, steps),
		});
	}
	/* 2. full-step patterns that are not already even */
	for (let k = 3; k <= half; k++)
	{
		const hits = theory_euclid(k, steps);

		if (hits.every((x) => x % 2 === 0))
			continue;
		out.push({
			name: `E(${k},${steps})`, vec: theory_template(hits, steps),
		});
	}
	return out;
}

const JOINT_16 = theory_joint_vecs(JOINT_ROWS_16, 16);
const JOINT_12 = theory_joint_vecs(JOINT_ROWS_12, 12);
const KICK_16 = theory_row_vecs(KICK_ROWS_16, 16);
const UPPER_16 = theory_row_vecs(UPPER_ROWS_16, 16);
const SHAPE_16 = theory_row_vecs(SHAPE_ROWS_16, 16);
const EUCLID_16 = theory_euclid_vecs(16);
const EUCLID_12 = theory_euclid_vecs(12);

/* a band as a zero-mean unit vector; null when silent or too flat */
function theory_band_vec(a: number[]): Float64Array | null
{
	/* 1. circular +-1 step smoothing, for swing and bin spill */
	const n = a.length, b = GROOVE_TUNE.blur;
	const s = a.map((x, i) =>
		(1 - 2 * b) * x + b * (a[(i - 1 + n) % n] + a[(i + 1) % n]));
	const mu = s.reduce((x, y) => x + y, 0) / n;
	const mx = Math.max(...s);
	/* 2. minus the mean, and a check against flat noise */
	const z = Float64Array.from(s, (x) => x - mu);
	let v2 = 0;

	for (const x of z)
		v2 += x * x;
	const sd = Math.sqrt(v2 / n);

	if (mx < GROOVE_TUNE.min_peak
		|| sd < GROOVE_TUNE.min_sd_ratio * mx
		|| mx - mu < GROOVE_TUNE.min_contrast * mx)
		return null;
	/* 3. unit L2 length */
	const inv = 1 / Math.sqrt(v2);

	return z.map((x) => x * inv);
}

/* correlation of a band with a template, the band read from step `rot` */
function theory_dot(
	z: Float64Array | null, tmpl: Float64Array, rot: number): number
{
	if (!z)
		return 0;
	let sum = 0;

	for (let i = 0; i < z.length; i++)
		sum += z[(i + rot) % z.length] * tmpl[i];
	return sum;
}

/* the snare layer: mid, or the discounted high band if it fits better */
function theory_upper_at(
	zv: (Float64Array | null)[], vec: Float64Array, rot: number,
	mid_only = false): number
{
	const ms = theory_dot(zv[1], vec, rot);

	if (mid_only)
		return ms;
	return Math.max(ms, GROOVE_TUNE.hi_weight * theory_dot(zv[2], vec, rot));
}

/* the score bonus of staying with the previous groove, and its rotation */
function theory_bonus(name: string, rot: number, prev?: t_name_state): number
{
	if (!prev || !prev.groove || prev.groove !== name)
		return 0;
	return prev.rot === rot ? GROOVE_TUNE.hyst_rot : GROOVE_TUNE.hyst_groove;
}

/* the best row of a list above `floor`, at one rotation or at every one */
function theory_best_row(
	z: Float64Array, rows: t_vec_row[], floor: number, rot?: number): string
{
	/* 1. the rotations to try */
	const rots = rot === undefined
		? Array.from({ length: z.length }, (_, r) => r) : [rot];
	let best = floor, name = "";

	/* 2. the first row to beat all earlier ones wins */
	for (const row of rows)
	{
		for (const r of rots)
		{
			const sc = theory_dot(z, row.vec, r);

			if (sc > best)
			{
				best = sc;
				name = row.name;
			}
		}
	}
	return name;
}

/* the name of one layer's own pattern, with the downbeat at `rot`: the kit
 * names at their fixed steps, else a shape, else a Euclidean rhythm */
function theory_layer_name(
	z: Float64Array | null, b: number, rot: number, steps: number): string
{
	if (!z)
		return "";
	/* 1. only the 16-step bar has kit names and shapes */
	const own = b === 0 ? KICK_16 : UPPER_16;
	const kit = steps === 16 ? own : [];
	const shapes = steps === 16 ? SHAPE_16 : [];
	const euclids = steps === 16 ? EUCLID_16 : EUCLID_12;
	const by_kit = theory_best_row(z, kit, GROOVE_TUNE.layer_min, rot);

	if (by_kit)
		return by_kit;
	/* 2. rotation-free shapes, then Euclid */
	return theory_best_row(z, shapes, GROOVE_TUNE.layer_min)
		|| theory_best_row(z, euclids, GROOVE_TUNE.euclid_min);
}

/* the leader of a name -> candidate map and the best score of the others */
function theory_pick(cands: Map<string, t_cand>):
	{ name: string; win: t_cand; runner: number }
{
	let name = "";
	let win: t_cand = { raw: -1, eff: -1, rot: 0, tie: -Infinity };
	let runner = 0;

	/* 1. the best effective score, remembering the one it displaced */
	for (const [nm, cand] of cands)
	{
		if (cand.eff > win.eff)
		{
			if (win.eff > runner)
				runner = win.eff;
			name = nm;
			win = cand;
		}
		else if (cand.eff > runner)
			runner = cand.eff;
	}
	return { name, win, runner };
}

/* every joint (kick, snare) groove at every rotation: the best rotation of
 * each groove name. Equal scores (a symmetric bar) go to the step where the
 * kick is louder than the rest, then to the previous rotation. */
function theory_joint_cands(
	bands: number[][], zv: (Float64Array | null)[], stride: number,
	prev?: t_name_state): Map<string, t_cand>
{
	/* 1. every groove row at every rotation, above its own floors */
	const cands = new Map<string, t_cand>(), steps = bands[0].length;

	for (const g of steps === 16 ? JOINT_16 : JOINT_12)
	{
		const k_min = g.kick_min ?? GROOVE_TUNE.joint_kick_min;
		const u_min = g.up_min ?? GROOVE_TUNE.joint_up_min;

		for (let r = 0; r < steps; r += stride)
		{
			const ks = theory_dot(zv[0], g.k_vec, r);
			const us = theory_upper_at(zv, g.u_vec, r, g.mid_only);

			if (ks < k_min || us < u_min)
				continue;
			const raw = 0.5 * ks + 0.5 * us;
			const eff = raw + theory_bonus(g.name, r, prev);
			const lo = bands[0][r], up = bands[1][r] + bands[2][r];
			const tie = lo - 0.1 * up
				+ (prev?.rot === r ? 1e-3 * (lo + 1) : 0);
			const cur = cands.get(g.name);

			if (!cur || eff > cur.eff + 1e-4
				|| (Math.abs(eff - cur.eff) <= 1e-4 && tie > cur.tie))
				cands.set(g.name, { raw, eff, rot: r, tie });
		}
	}
	return cands;
}

/* the single-layer candidates: a kit name on one layer, a clave or tresillo
 * on any layer, or a Euclidean rhythm on any layer */
function theory_single_cands(
	zv: (Float64Array | null)[], steps: number, stride: number,
	prev?: t_name_state): Map<string, t_cand>
{
	const cands = new Map<string, t_cand>();
	const record = (nm: string, raw: number, r: number): void =>
	{
		const eff = raw + theory_bonus(nm, r, prev);
		const cur = cands.get(nm);

		if (!cur || eff > cur.eff)
			cands.set(nm, { raw, eff, rot: r, tie: 0 });
	};

	/* 1. kit and shapes exist on the 16-step bar only */
	if (steps === 16)
	{
		for (const row of KICK_16)
		{
			for (let r = 0; r < steps; r += stride)
				record(row.name, theory_dot(zv[0], row.vec, r), r);
		}
		for (const row of UPPER_16)
		{
			for (let r = 0; r < steps; r += stride)
				record(row.name, theory_upper_at(zv, row.vec, r), r);
		}
		for (const row of SHAPE_16)
		{
			for (let b = 0; b < 3; b++)
			{
				for (let r = 0; r < steps; r += stride)
					record(row.name, theory_dot(zv[b], row.vec, r), r);
			}
		}
	}
	/* 2. Euclid on any layer */
	for (const row of steps === 16 ? EUCLID_16 : EUCLID_12)
	{
		for (let b = 0; b < 3; b++)
		{
			for (let r = 0; r < steps; r += stride)
			{
				const sc = theory_dot(zv[b], row.vec, r);

				if (sc >= GROOVE_TUNE.euclid_min)
					record(row.name, sc, r);
			}
		}
	}
	return cands;
}

/* the answer for a chosen groove: its layer names at its rotation */
function theory_answer(
	zv: (Float64Array | null)[], steps: number, name: string,
	pick: { win: t_cand; runner: number }): t_name_result
{
	const names = [0, 1, 2].map((b) =>
		theory_layer_name(zv[b], b, pick.win.rot, steps));

	return {
		names,
		groove: name,
		rot: pick.win.rot,
		score: pick.win.raw,
		margin: Math.max(0, pick.win.eff - pick.runner),
		state: { groove: name, rot: pick.win.rot },
	};
}

/* Name the groove of 3 layers (low, mid, high) of `steps` un-normalised step
 * energies, and find which step is the downbeat. `prev` is the last answer's
 * state, so a locked groove survives a dip. `stride`: the downbeat is tried
 * on every stride-th step only (4 when step 0 is known to be a beat, so the
 * bar starts on a beat; 1 when nothing is known about the steps). */
export function theory_name_groove(
	bands: number[][], steps: number, prev?: t_name_state,
	stride = 1): t_name_result
{
	/* 1. only 16 and 12 step bars, with three layers */
	if ((steps !== 16 && steps !== 12) || bands.length < 3)
		return {
			names: ["", "", ""], groove: "", rot: prev?.rot ?? 0,
			score: 0, margin: 0, state: { groove: "", rot: prev?.rot ?? 0 },
		};
	/* 2. a joint (kick, snare) groove wins first; a locked one may sink */
	const zv = [0, 1, 2].map((b) => theory_band_vec(bands[b]));
	const joint = theory_pick(
		theory_joint_cands(bands, zv, stride, prev));
	const j_floor = prev?.groove && prev.groove === joint.name
		? GROOVE_TUNE.joint_min - GROOVE_TUNE.hyst_drop : GROOVE_TUNE.joint_min;

	if (joint.name && joint.win.raw >= j_floor)
		return theory_answer(zv, steps, joint.name, joint);
	/* 3. else one layer alone, with a stricter floor */
	const single = theory_pick(
		theory_single_cands(zv, steps, stride, prev));
	const s_floor = prev?.groove && prev.groove === single.name
		? GROOVE_TUNE.single_min - GROOVE_TUNE.hyst_drop
		: GROOVE_TUNE.single_min;

	if (single.name && single.win.raw >= s_floor)
		return theory_answer(zv, steps, single.name, single);
	/* 4. no clear groove: the downbeat is the strongest kick step */
	let rot = prev?.rot ?? 0, best_lo = -1;

	for (let r = 0; r < steps; r += stride)
	{
		if (bands[0][r] > best_lo)
		{
			best_lo = bands[0][r];
			rot = r;
		}
	}
	return {
		names: ["", "", ""], groove: "", rot,
		score: Math.max(0, joint.win.raw, single.win.raw),
		margin: 0, state: { groove: "", rot },
	};
}
