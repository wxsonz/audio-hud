// The beat grid: where in the period the beat is. The last 4 s of the onset
// function place it to the frame; a fold of the last two minutes says which
// place of the period it is.
import { OLEN, ORATE } from "../../shared/index.ts";
import { engine_bpm_exact, engine_mod } from "./engine_state.ts";
import type { t_engine } from "./engine_state.ts";

/* Tunables of the beat's long memory (FLOW-4). Measured on the true beats
 * of the 52 charted songs of docs/TRUTH-SET.md: the on-beat has more squared
 * onset energy than the off-beat in 76 % of the views when 2 s are
 * remembered, in 87 % with 20 s, 90 % with 40 s and 92 % with 120 s. In the
 * engine the beat is within 40 ms in 89 % of the views with these (68 %
 * from the last 4 s alone). */
export const BEAT_TUNE =
{
	/* bins of the fold of one beat (the length of t_engine.beatFold) */
	bins: 24,
	/* seconds the fold remembers */
	memory_s: 120,
	/* a place of the period is this many bins either side of it */
	near: 3,
	/* the beat moves to another place of the period when that place holds
	 * this many times the energy of its own */
	flip_ratio: 1.05,
	/* the last 4 s place the beat within this part of a period either side
	 * of the anchor, and the anchor follows by `follow` of the way at each
	 * update */
	agree: 0.125,
	follow: 0.3,
	/* a lock this share away from the one the fold was started at is
	 * another tempo: the memory starts over */
	restart: 0.02,
} as const;

/* one onset value into the beat's long memory, at its place in the beat */
export function engine_beat_fold(e: t_engine, v: number): void
{
	const fold = e.beatFold, n = fold.length;

	if (!Number.isFinite(e.beatAnchor) || !Number.isFinite(e.beatP))
		return;
	const pos = engine_mod(e.oCount - 1 - e.beatAnchor, e.beatP) / e.beatP;
	const fade = Math.exp(-1 / (ORATE * BEAT_TUNE.memory_s));

	for (let k = 0; k < n; k++)
		fold[k] *= fade;
	fold[Math.min(n - 1, Math.floor(pos * n))] += v * v;
}

/* the memory starts over: the onsets still in the ring (8 s at most), each
 * at its place in the beat and faded by its age */
function engine_beat_refold(e: t_engine): void
{
	const fold = e.beatFold, n = fold.length;
	const len = Math.min(e.oCount, OLEN);
	const fade = Math.exp(-1 / (ORATE * BEAT_TUNE.memory_s));

	fold.fill(0);
	for (let t = e.oCount - len; t < e.oCount; t++)
	{
		const pos = engine_mod(t - e.beatAnchor, e.beatP) / e.beatP;
		const v = e.onset[t % OLEN];

		fold[Math.min(n - 1, Math.floor(pos * n))]
			+= v * v * fade ** (e.oCount - 1 - t);
	}
}

/* the anchor moves `k` bins later, to the energy the fold holds there */
function engine_beat_move(e: t_engine, k: number): void
{
	const fold = e.beatFold, n = fold.length;
	const old = Float64Array.from(fold);

	/* 1. whole bins: the fold moves with the anchor */
	e.beatAnchor += (k / n) * e.beatP;
	for (let i = 0; i < n; i++)
		fold[i] = old[engine_mod(i + k, n)];
	/* 2. the part of a bin: the anchor alone, to the middle of the energy
	 * around it (bin i holds the places i / n to (i + 1) / n of the period) */
	let sum = 0, at = 0;

	for (let i = -BEAT_TUNE.near; i < BEAT_TUNE.near; i++)
	{
		const v = fold[engine_mod(i, n)];

		sum += v;
		at += v * (i + 0.5);
	}
	if (sum > 0)
		e.beatAnchor += (at / sum / n) * e.beatP;
}

/* the remembered energy within BEAT_TUNE.near bins of bin `at` */
function engine_beat_near(e: t_engine, at: number): number
{
	const n = e.beatFold.length;
	let s = 0;

	for (let k = -BEAT_TUNE.near; k < BEAT_TUNE.near; k++)
		s += e.beatFold[engine_mod(at + k, n)];
	return s;
}

/* the place of the beat (bins from the anchor) with the most remembered
 * energy, when it has BEAT_TUNE.flip_ratio times the anchor's own; else 0 */
function engine_beat_best(e: t_engine): number
{
	/* 1. the best place of all */
	const n = e.beatFold.length, own = engine_beat_near(e, 0);
	let best = 0, best_s = own;

	for (let b = 1; b < n; b++)
	{
		const s = engine_beat_near(e, b);

		if (s > best_s)
		{
			best_s = s;
			best = b;
		}
	}
	/* 2. it has to be clearly ahead */
	return best_s > BEAT_TUNE.flip_ratio * own ? best : 0;
}

/* the phase (frames back from the newest) whose beats collect the most onset
 * energy of the last 4 s */
function engine_beat_phase(e: t_engine, P: number): number
{
	const span = ORATE * 4, o = e.onset;
	let best = 0, best_s = -1;

	/* 1. every phase in steps of half a frame: the sum over its beats */
	for (let ph = 0; ph < P; ph += 0.5)
	{
		let s = 0;

		for (let t = ph; t < span; t += P)
			s += o[(((e.oCount - 1 - Math.round(t)) % OLEN) + OLEN) % OLEN];
		if (s > best_s)
		{
			best_s = s;
			best = ph;
		}
	}
	return best;
}

/* How far (frames, within BEAT_TUNE.agree of a period either side) from the
 * anchor's beats the onsets of the last 4 s line up best. Only around the
 * anchor: the best place of the whole period is often the off-beat, and a
 * swung off-beat is not half a period from the beat, so a beat read as
 * "the off-beat minus half" sat up to an eighth of a beat late (swing 54 to
 * 62 %) and the swing read 50. */
function engine_beat_near_phase(e: t_engine, P: number): number
{
	const span = ORATE * 4, o = e.onset, w = BEAT_TUNE.agree * P;
	const back = e.oCount - 1 - e.beatAnchor;
	let best = 0, best_s = 0;

	/* 1. every offset in steps of half a frame: the sum over its beats;
	 * of equal sums the one nearest the anchor */
	for (let k = -Math.floor(2 * w); k <= 2 * w; k++)
	{
		let s = 0;

		for (let t = engine_mod(back - k / 2, P); t < span; t += P)
			s += o[(((e.oCount - 1 - Math.round(t)) % OLEN) + OLEN) % OLEN];
		if (s > best_s || (s === best_s && Math.abs(k) < Math.abs(2 * best)))
		{
			best_s = s;
			best = k / 2;
		}
	}
	/* 2. frames from the anchor's beat, later is positive. The best place
	 * at the edge of the span is the slope of something further away (a
	 * sixteenth note), not a place of the beat: the anchor stands */
	return Math.abs(best) > w - 1 ? 0 : best;
}

/* Beat grid: where in the period the onsets line up. The last 4 s place the
 * beat to the frame, but in music driven by eighth notes they cannot tell the
 * beat from the off-beat, and a swung hat can pull them a third of a beat
 * away; the long memory of the fold decides where in the period the beat is.
 * The fold is kept relative to the followed beat, not to the clock: a period
 * that is a little off then moves the anchor and does not smear the fold. */
export function engine_update_beat(e: t_engine): void
{
	/* 1. needs a tempo and 4 s of onsets */
	const bpm = e.bpmLocked;

	if (!Number.isFinite(bpm) || e.oCount < ORATE * 4)
	{
		e.beatFrame = NaN;
		e.beatAnchor = NaN;
		return;
	}
	/* 2. a tempo somewhere else starts the memory over, at the beat the
	 * last 4 s point at and with the onsets already heard */
	const P = (60 * ORATE) / engine_bpm_exact(e);
	const moved = Math.abs(bpm / e.beatFoldBpm - 1) > BEAT_TUNE.restart;

	e.beatP = P;
	if (!Number.isFinite(e.beatAnchor) || moved)
	{
		e.beatAnchor = e.oCount - 1 - engine_beat_phase(e, P);
		e.beatFoldBpm = bpm;
		engine_beat_refold(e);
	}
	/* 3. the remembered energy says where in the period the beat is */
	const best = engine_beat_best(e);

	if (best)
		engine_beat_move(e, best);
	/* 4. the anchor up to the newest beat (whole beats); the last 4 s then
	 * place the beat to the frame, around the anchor only, and the anchor
	 * follows a part of the way */
	e.beatAnchor += Math.floor((e.oCount - 1 - e.beatAnchor) / P) * P;
	const d = engine_beat_near_phase(e, P);

	e.beatFrame = e.beatAnchor + d > e.oCount - 1
		? e.beatAnchor + d - P : e.beatAnchor + d;
	e.beatAnchor += BEAT_TUNE.follow * d;
}
