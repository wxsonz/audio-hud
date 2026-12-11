// The bar's beat 1 by the harmony: the chord change and the bass note change
// folded onto the necklace's bar ring, and the beat they point at.
import { HOP, NECK_SUB, RATE } from "../../shared/index.ts";
import { engine_mod } from "./engine_state.ts";
import type { t_engine } from "./engine_state.ts";
import { engine_mostly_notes } from "./engine_tonal.ts";

/* seconds between two chroma frames (every 4th hop) */
const CHROMA_S = (4 * HOP) / RATE;

export const DOWN_TUNE =
{
	/* Beat 1 by the harmony: chords and bass notes change on beat 1 more than
	 * on any other beat. Measured on the true beats of 38 charted songs in
	 * 4/4 (docs/TRUTH-SET.md), 20 s remembered, the share of views whose
	 * strongest beat is beat 1: chord change over 4 chroma frames each side
	 * 53 %, over 16 frames 74 %, bass note change over 8 frames 76 %, the two
	 * together 83 %; kick energy 40 %, all onsets 20 % (chance 25 %). In the
	 * engine, on its own beats: 60 % (24 % from the drum templates alone).
	 * Each change is remembered for decay_s and belongs to the nearest
	 * beat; a beat's score is the sum of its shares of the two changes; the
	 * namer's beat 1 moves by whole beats to the best-scoring beat when that
	 * beat has `ratio` times the score of the namer's own (0: off) */
	span: 16,
	bass_span: 8,
	decay_s: 20,
	ratio: 1.15,
	/* a cue counts only while its mean change is above its floor: drums
	 * alone have no harmony, and what they leave in the rings is noise (the
	 * labelled loops of tests/support, drums alone: chords up to 0.014,
	 * bass up to 0.085 since a bass note is no longer held through the
	 * gap between two hits, BASS_TUNE.bridge). On the charted songs the
	 * bass floor at 0.07, 0.09, 0.11 and 0.14 reads beat 1 in 74, 74, 73
	 * and 71 % of the views */
	floor: [0.02, 0.09],
} as const;

/* two empty rings of `bins` bins (0: none, the necklace has no ring) */
export function engine_down_alloc(e: t_engine, bins: number): void
{
	e.neckHarm = bins
		? [new Float64Array(bins), new Float64Array(bins)] : [];
	e.neckHarmN = [0, 0];
}

/* the rings move by `k` bins with the necklace's: what was at i + k is now
 * at i */
export function engine_down_rotate(e: t_engine, k: number): void
{
	for (const ring of e.neckHarm)
	{
		const old = Float64Array.from(ring), R = ring.length;

		for (let i = 0; i < R; i++)
			ring[i] = old[engine_mod(i + k, R)];
	}
}

/* A change of harmony (`cue` 0: the chords, 1: the bass note) of size `v`
 * at frame index `at`, one chroma frame after the cue's last one: folded
 * onto the bar ring, where it says which beat is beat 1. */
export function engine_down_add(
	e: t_engine, cue: number, v: number, at: number): void
{
	/* 1. needs a ring */
	const ring = e.neckHarm[cue];

	if (!ring || !Number.isFinite(e.neckP))
		return;
	/* 2. fade the memory, add this change at its place in the bar */
	const R = ring.length, bar = (e.neckSteps / 4) * e.neckP;
	const pos = (((at - e.neckAnchor) % bar) + bar) % bar;
	const fade = Math.exp(-CHROMA_S / DOWN_TUNE.decay_s);

	for (let k = 0; k < R; k++)
		ring[k] *= fade;
	ring[Math.floor((pos / bar) * R) % R] += v;
	e.neckHarmN[cue] = e.neckHarmN[cue] * fade + 1;
}

/* Each beat's score from the bar start `rot` (a step) at sub-step offset
 * `off`: the sum over the cues of the beat's share of the cue's change, a
 * change belonging to the nearest beat. */
function engine_down_scores(
	e: t_engine, rot: number, off: number): number[]
{
	const beats = e.neckSteps / 4, per = 4 * NECK_SUB;
	const scores = new Array<number>(beats).fill(0);

	for (let cue = 0; cue < e.neckHarm.length; cue++)
	{
		/* 1. the cue's change around each beat */
		const ring = e.neckHarm[cue], R = ring.length;
		const by_beat = new Array<number>(beats).fill(0);
		let total = 0;

		for (let b = 0; b < beats; b++)
		{
			const mid = (rot + 4 * b) * NECK_SUB - off;

			for (let j = -per / 2; j < per / 2; j++)
				by_beat[b] += ring[engine_mod(mid + j, R)];
			total += by_beat[b];
		}
		/* 2. as shares, when there is harmony to speak of */
		if (total <= DOWN_TUNE.floor[cue] * e.neckHarmN[cue])
			continue;
		for (let b = 0; b < beats; b++)
			scores[b] += by_beat[b] / total;
	}
	return scores;
}

/* The namer's beat 1, moved by whole beats to the beat where the harmony
 * changes most, when that beat clearly out-scores the namer's own. */
export function engine_down_rot(e: t_engine, rot: number, off: number): number
{
	/* 1. the best-scoring beat of the bar, the namer's own first */
	if (!DOWN_TUNE.ratio || !e.neckHarm.length || !engine_mostly_notes(e))
		return rot;
	const scores = engine_down_scores(e, rot, off);
	let best = 0;

	for (let b = 1; b < scores.length; b++)
	{
		if (scores[b] > scores[best])
			best = b;
	}
	/* 2. it replaces the namer's only when clearly ahead */
	return scores[best] > DOWN_TUNE.ratio * scores[0]
		? (rot + 4 * best) % e.neckSteps : rot;
}
