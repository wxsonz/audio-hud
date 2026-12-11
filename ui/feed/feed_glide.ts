// ui/feed: the display copies the tiles draw, gliding toward the latest data.
import { BAL, RADAR_BANDS, ROWS } from "../../shared/index.ts";
import type { t_radar, t_stats } from "../../shared/index.ts";
import type { t_tone_display } from "../../shared/ui_context.ts";
import { lib_ease } from "../../lib/index.ts";

export type t_glide_flags = { tone: boolean; bal: boolean; stereo: boolean };

export type t_glide_state =
{
	long_term: Float32Array;
	radar: t_radar;
	balance: Float64Array;
	tone: t_tone_display;
};

/* what the display copies move toward */
export type t_glide_targets =
{
	long_term: Float32Array;
	radar: t_radar;
	stats: t_stats | null;
};

/* time constants (s): 10 Hz data and 60 Hz radar */
const TAU_SLOW_S = 0.07;
const TAU_RADAR_S = 0.02;

/* a step under eps (well below a pixel) counts as settled */
const EPS_LONG_TERM = 0.05;
const EPS_RADAR_XY = 0.003;
const EPS_RADAR_LEV = 0.1;
const EPS_BALANCE = 0.02;
const EPS_SIDE = 0.001;

/* tone display fields that move with the tone group, and their epsilon */
const TONE_FIELDS: [keyof t_tone_display, number][] =
[
	["slope", 0.005], ["centroid", 2], ["rolloff", 5], ["cutoff", 5],
];

export function glide_create(): t_glide_state
{
	return {
		long_term: new Float32Array(ROWS).fill(-300),
		radar: {
			x: new Float32Array(RADAR_BANDS),
			y: new Float32Array(RADAR_BANDS),
			lev: new Float32Array(RADAR_BANDS).fill(-120),
		},
		balance: new Float64Array(BAL.length),
		tone: {
			slope: NaN, centroid: NaN, rolloff: NaN, cutoff: NaN, side: NaN,
		},
	};
}

/* one value a fraction k of the way; a missing or silent end jumps */
function glide_to(cur: number, to: number, k: number): number
{
	if (!Number.isFinite(cur) || !Number.isFinite(to))
		return to;
	if (cur <= -200 || to <= -200)
		return to;
	return cur + (to - cur) * k;
}

/* NaN to number counts as a move; NaN to NaN is settled (silence has
 * no slope or cutoff, and must not keep a frame loop alive) */
function glide_moved(cur: number, next: number, eps: number): boolean
{
	if (Number.isNaN(cur) && Number.isNaN(next))
		return false;
	return !(Math.abs(next - cur) <= eps);
}

/* glide every entry of cur toward to; true while one still moves */
function glide_array(
	cur: Float32Array | Float64Array, to: ArrayLike<number>, k: number,
	eps: number): boolean
{
	let moved = false;

	for (let i = 0; i < cur.length; i++)
	{
		const next = glide_to(cur[i], to[i], k);

		if (glide_moved(cur[i], next, eps))
			moved = true;
		cur[i] = next;
	}
	return moved;
}

/* glide one field of the tone display; true while it still moves */
function glide_field(
	tone: t_tone_display, key: keyof t_tone_display, to: number,
	step: { k: number; eps: number }): boolean
{
	const next = glide_to(tone[key], to, step.k);
	const moved = glide_moved(tone[key], next, step.eps);

	tone[key] = next;
	return moved;
}

/* tone_glides false: the long-term spectrum, the balance and the tone
 * numbers jump to their targets (the engine sends them raw) */
export function glide_step(
	g: t_glide_state, targets: t_glide_targets, dt_s: number,
	tone_glides: boolean): t_glide_flags
{
	const k_slow = lib_ease(dt_s, TAU_SLOW_S);
	const k_tone = tone_glides ? k_slow : 1;
	const k_radar = lib_ease(dt_s, TAU_RADAR_S);
	const { radar, stats } = targets;
	let tone_moved = false;

	/* 1. the long-term spectrum and the radar */
	const long_term = glide_array(
		g.long_term, targets.long_term, k_tone, EPS_LONG_TERM);
	let radar_moved = glide_array(g.radar.x, radar.x, k_radar, EPS_RADAR_XY);

	if (glide_array(g.radar.y, radar.y, k_radar, EPS_RADAR_XY))
		radar_moved = true;
	if (glide_array(g.radar.lev, radar.lev, k_radar, EPS_RADAR_LEV))
		radar_moved = true;
	if (!stats)
		return { tone: long_term, bal: false, stereo: radar_moved };

	/* 2. the balance bands and the tone numbers (stats exist from here) */
	const bal = glide_array(g.balance, stats.bal, k_tone, EPS_BALANCE);

	for (const [key, eps] of TONE_FIELDS)
	{
		if (glide_field(g.tone, key, stats[key], { k: k_tone, eps }))
			tone_moved = true;
	}

	/* 3. the stereo side value moves with the radar */
	const side = glide_field(
		g.tone, "side", stats.side, { k: k_slow, eps: EPS_SIDE });

	return {
		tone: long_term || tone_moved, bal, stereo: radar_moved || side,
	};
}
