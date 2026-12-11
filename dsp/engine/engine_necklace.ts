// The rhythm necklace: the drum bands' onset energy, folded onto the steps of
// one bar on a phase grid that follows the beat tracker, and named. The
// design and its numbers are ported from the necklace lab's front.ts.
import { NECK_SUB, OLEN, ORATE, RATE } from "../../shared/index.ts";
import type { t_neck } from "../../shared/index.ts";
import type { t_fft } from "../fft/index.ts";
import { theory_name_groove } from "../theory/index.ts";
import { engine_down_alloc, engine_down_rot, engine_down_rotate }
	from "./engine_downbeat.ts";
import { engine_bpm_exact, engine_mod, ONSET_BACK }
	from "./engine_state.ts";
import type { t_engine, t_neck_vote } from "./engine_state.ts";

/* Tunables (FLOW-4, decision 006). Frequencies in Hz, times in frames of the
 * onset function (93.75 per second) unless named otherwise. */
export const NECK_TUNE =
{
	/* low / mid / high: kick, snare crack, hats (the old ones were <150 Hz,
	 * <2 kHz, <11 kHz, mostly vocals and chords in the middle) */
	bands_hz: [[40, 150], [150, 5000], [5000, 16000]],
	/* the flux floor of each band, relative to the frame's mean bin power. A
	 * floor under the loudest bins makes an onset count by how loud it is, not
	 * only how sudden: low at the mean, mid and high 20 dB under it */
	floor_rel: [1, 0.01, 0.01],
	/* an onset: the local maximum over +-peak_half frames... */
	peak_half: 2,
	/* ...above the median of the peak_win frames before it... */
	peak_win: 24,
	/* ...plus this much flux */
	peak_delta: 0.05,
	/* memory of the ring, s */
	decay_s: 8,
	/* a step is lit when its 0..1 energy is above its layer's act_level
	 * and above the layer's mean by its act_over (low, mid, high). Hats
	 * are played on more steps than they are accented on, so the high
	 * layer lights lower: on 23 annotated drum recordings
	 * (docs/TRUTH-SET.md) 0.55 and 0.15 lit 3.7 of its steps where 6.5
	 * are played, F1 65 % alone and 66 % with the band; 0.4 and 0 read 71 %
	 * and 74 %. For the low and the mid layer 0.55 and 0.15 are the best
	 * of 0.2 to 0.7 and 0 to 0.2 */
	act_level: [0.55, 0.55, 0.4],
	act_over: [0.15, 0.15, 0],
	/* the namer's answers (once per 100 ms) vote for what is shown; a vote
	 * fades over vote_n updates. A different groove or downbeat is shown
	 * once its votes are switch_ratio times the shown one's and at least
	 * switch_min */
	vote_n: 15,
	switch_ratio: 1.5,
	switch_min: 3,
	/* steps in a beat: a bar starts on a beat of the tempo. Before
	 * 2026-12-11 it could start on any step, and on the 52 charted songs of
	 * docs/TRUTH-SET.md it started on the tempo's off-beat in 22 % of the
	 * views whose beat was right */
	beat: 4,
} as const;

/* power bins kept from the 2048-point spectrum: 0..683, up to 16 kHz */
export const NECK_BINS = 684;

function engine_median(a: number[]): number
{
	const s = [...a].sort((x, y) => x - y);

	return s.length ? s[s.length >> 1] : 0;
}

/* start again: no ring, no history, no name (new track, or silence) */
export function engine_neck_clear(e: t_engine): void
{
	e.neck = [];
	e.neckP = NaN;
	e.neckSeenBeat = NaN;
	e.neckRotRem = 0;
	e.neckOff = 0;
	e.neckDown = NaN;
	e.neckGroove = "";
	e.neckNames = ["", "", ""];
	e.neckVotes = [];
	e.neckShown = null;
	e.neckPrevOk = false;
	e.neckHist = [[], [], []];
	engine_down_alloc(e, 0);
}

/* Per band, the mean positive log-power jump since the previous frame. Both
 * frames are floored with this frame's floor, so a frame that is suddenly
 * louder raises the bar for its own quiet bins. Null on the first frame. */
function engine_neck_flux(
	e: t_engine, f2: t_fft, total: number): number[] | null
{
	/* 1. the bins of each band, and its floor at this frame's loudness */
	const bin_hz = RATE / f2.n, mean_p = total / f2.half;
	const p = f2.pSum, prev = e.neckPrev;
	const o = [0, 0, 0];

	for (let b = 0; e.neckPrevOk && b < 3; b++)
	{
		const [lo_hz, hi_hz] = NECK_TUNE.bands_hz[b];
		const lo = Math.max(2, Math.ceil(lo_hz / bin_hz));
		const hi = Math.min(NECK_BINS, Math.ceil(hi_hz / bin_hz));
		const fl = Math.max(1e-12, mean_p * NECK_TUNE.floor_rel[b]);
		let sum = 0;

		/* 2. 10 log10 of the ratio of the floored powers, rises only */
		for (let k = lo; k < hi; k++)
		{
			if (p[k] > prev[k])
				sum += 10 * Math.log10((p[k] + fl) / (prev[k] + fl));
		}
		o[b] = sum / (hi - lo);
	}
	/* 3. keep this frame for the next */
	const first = !e.neckPrevOk;

	prev.set(p.subarray(0, NECK_BINS));
	e.neckPrevOk = true;
	return first ? null : o;
}

/* The onsets of this update: a band's value is its flux excess at a local
 * maximum, picked `peak_half` frames late (it needs the frames after it). */
function engine_neck_peaks(e: t_engine, o: number[]): number[]
{
	const half = NECK_TUNE.peak_half, v = [0, 0, 0];

	for (let b = 0; b < 3; b++)
	{
		/* 1. the last peak_win + 2 half + 1 frames of this band */
		const h = e.neckHist[b];

		h.push(o[b]);
		if (h.length > NECK_TUNE.peak_win + half + 1)
			h.shift();
		if (h.length < 2 * half + 1)
			continue;
		/* 2. the frame in the middle is the one judged */
		const c = h.length - 1 - half, x = h[c];
		let is_max = true;

		for (let j = c - half; j <= c + half; j++)
		{
			if (j !== c && h[j] >= x)
				is_max = false;
		}
		const thr = engine_median(h.slice(0, c)) + NECK_TUNE.peak_delta;

		if (is_max && x > thr)
			v[b] = x - thr;
	}
	return v;
}

/* the ring moves by `k` bins: what was at i + k is now at i, and so do the
 * downbeat and the candidate one, which are positions on it */
function engine_neck_rotate(e: t_engine, k: number): void
{
	/* 1. the three drum rings */
	for (const a of e.neck)
	{
		const old = Float64Array.from(a);
		const n = a.length;

		for (let i = 0; i < n; i++)
			a[i] = old[engine_mod(i + k, n)];
	}
	/* 2. the harmony ring, the downbeat and the votes */
	const R = e.neckSteps * NECK_SUB;

	engine_down_rotate(e, k);
	e.neckDown = engine_mod(e.neckDown - k, R);
	for (const c of e.neckVotes)
		c.down = engine_mod(c.down - k, R);
}

/* The ring keeps NECK_SUB bins per step: the beat tracker's phase is rarely
 * exact, and folding straight onto the steps would split every hit across two
 * neighbours. The view picks the sub-step offset that makes the pattern
 * sharpest.
 *
 * The phase grid: the period is the fractional tempo, the ring restarts only
 * when the bar length changes, and the stored hits move with the anchor. */
function engine_neck_grid(e: t_engine, steps: number, at: number): number
{
	/* 1. the period: the exact tempo */
	const R = steps * NECK_SUB;
	const P = (60 * ORATE) / engine_bpm_exact(e);

	/* 2. a new bar length starts a ring; a new period keeps the bar phase */
	if (steps !== e.neckSteps || !e.neck.length)
	{
		e.neckSteps = steps;
		e.neckP = P;
		e.neckAnchor = Number.isFinite(e.beatFrame) ? e.beatFrame : at;
		e.neckRotRem = 0;
		e.neckOff = 0;
		e.neck = [0, 1, 2].map(() => new Float64Array(R));
		engine_down_alloc(e, R);
		e.neckDown = NaN;
		e.neckVotes = [];
	}
	if (P !== e.neckP)
	{
		const bar0 = (steps / 4) * e.neckP, bar1 = (steps / 4) * P;
		const x = ((((at - e.neckAnchor) % bar0) + bar0) % bar0) / bar0;

		e.neckAnchor = at - x * bar1;
		e.neckP = P;
	}
	/* 3. the beat moved: nudge the anchor (under half a beat) and move the
	 * stored pattern with it, keeping the part of a bin that did not fit */
	if (Number.isFinite(e.beatFrame) && e.beatFrame !== e.neckSeenBeat)
	{
		e.neckSeenBeat = e.beatFrame;
		let d = (((e.beatFrame - e.neckAnchor) % P) + P) % P;

		if (d > P / 2)
			d -= P;
		e.neckAnchor += d;
		const bins = (d / ((steps / 4) * P)) * R + e.neckRotRem;
		const k = Math.round(bins);

		e.neckRotRem = bins - k;
		if (k)
			engine_neck_rotate(e, k);
	}
	return (steps / 4) * P;
}

/* fold one frame's onset values into the bar ring at frame index `at` */
function engine_neck_add(e: t_engine, v: number[], at: number): void
{
	/* 1. needs a locked tempo */
	if (!Number.isFinite(e.bpmLocked))
		return;
	const steps = e.meter === 3 ? 12 : 16, R = steps * NECK_SUB;
	const bar = engine_neck_grid(e, steps, at);
	/* 2. decay everything, add this frame at its place in the bar */
	const pos = (((at - e.neckAnchor) % bar) + bar) % bar;
	const st = Math.floor((pos / bar) * R) % R;
	const dec = Math.exp(-1 / (ORATE * NECK_TUNE.decay_s));

	for (let b = 0; b < 3; b++)
	{
		const a = e.neck[b];

		for (let k = 0; k < R; k++)
			a[k] *= dec;
		a[st] += v[b];
	}
}

/* one hop's 2048-point spectrum. The caller has already counted this hop's
 * onset value, so its frame index is oCount - 1. */
export function engine_neck_frame(
	e: t_engine, f2: t_fft, total: number): void
{
	const o = engine_neck_flux(e, f2, total);

	e.onsetLow[(e.oCount - 1) % OLEN] = o ? o[0] : 0;
	if (o)
		engine_neck_add(e, engine_neck_peaks(e, o),
			e.oCount - 1 - NECK_TUNE.peak_half);
}

/* fold the fine ring onto `steps` steps, each step a window of NECK_SUB bins
 * starting `off` bins early */
function engine_neck_fold(e: t_engine, off: number): number[][]
{
	const steps = e.neckSteps, R = steps * NECK_SUB;

	return e.neck.map((a) => Array.from({ length: steps }, (_, k) =>
	{
		let x = 0;

		for (let j = 0; j < NECK_SUB; j++)
			x += a[(((k * NECK_SUB - off + j) % R) + R) % R];
		return x;
	}));
}

/* the sub-step offset whose steps have the most uneven energy (sum of
 * squares over the squared sum), with a little hysteresis */
function engine_neck_offset(e: t_engine): number
{
	/* 1. score every offset, keeping the best */
	let best_off = e.neckOff, best_sh = -1;

	for (let off = 0; off < NECK_SUB; off++)
	{
		let sh = 0;

		for (const a of engine_neck_fold(e, off))
		{
			let s1 = 0, s2 = 0;

			for (const x of a)
			{
				s1 += x;
				s2 += x * x;
			}
			sh += s1 > 0 ? s2 / (s1 * s1) : 0;
		}
		const margin = off === e.neckOff ? 0.97 : 1.03;

		if (sh > best_sh * margin || best_sh < 0)
		{
			best_sh = sh;
			best_off = off;
		}
	}
	return best_off;
}

/* a layer scaled to 0..1 (lowest step 0, highest 1; flat is all 0) */
function engine_neck_scale(a: number[]): number[]
{
	const lo = Math.min(...a), hi = Math.max(...a);

	return a.map((x) => (hi > lo ? (x - lo) / (hi - lo) : 0));
}

/* the steps of the 0..1 layer `band` that are lit */
function engine_neck_lit(a: number[], band: number): number[]
{
	const mu = a.reduce((x, y) => x + y, 0) / a.length;
	const level = NECK_TUNE.act_level[band], over = NECK_TUNE.act_over[band];

	return a.map((x, k) => (x >= level && x > mu + over ? k : -1))
		.filter((k) => k >= 0);
}

/* the step of the fold at sub-step offset `off` that starts nearest to ring
 * bin `bin` */
function engine_neck_step(bin: number, off: number, steps: number): number
{
	return engine_mod(Math.round((bin + off) / NECK_SUB), steps);
}

/* two ring positions are the same downbeat when under half a step apart */
function engine_neck_near(a: number, b: number, R: number): boolean
{
	const d = engine_mod(a - b, R);

	return Math.min(d, R - d) <= NECK_SUB / 2;
}

/* The namer's answer votes, and what is shown changes only when another
 * answer clearly out-votes it: a symmetric bar whose answer alternates
 * between two downbeats, or a noisy mix whose answer wanders, holds still.
 * The first answer after a new ring goes on at once. */
function engine_neck_vote(
	e: t_engine, groove: string, down: number, names: string[]): void
{
	/* 1. fade every vote, add this answer's */
	const R = e.neckSteps * NECK_SUB;
	const same = (g: string, d: number, c: t_neck_vote): boolean =>
		g === c.groove && engine_neck_near(d, c.down, R);
	const fade = Math.exp(-1 / NECK_TUNE.vote_n);

	for (const c of e.neckVotes)
		c.v *= fade;
	e.neckVotes = e.neckVotes.filter((c) => c.v > 0.05);
	const mine = e.neckVotes.find((c) => same(groove, down, c));

	if (mine)
	{
		mine.v += 1;
		mine.down = down;
	}
	else
		e.neckVotes.push({ groove, down, v: 1 });
	/* 2. the shown answer again: follow its exact position and names */
	const first = !Number.isFinite(e.neckDown);

	if (!first && groove === e.neckGroove
		&& engine_neck_near(down, e.neckDown, R))
	{
		e.neckDown = down;
		e.neckNames = names;
		return;
	}
	/* 3. a different answer replaces it once it out-votes it */
	const held = e.neckVotes.find((c) =>
		same(e.neckGroove, e.neckDown, c))?.v ?? 0;
	const v = (mine?.v ?? 1);

	if (first || (v >= NECK_TUNE.switch_min
		&& v > NECK_TUNE.switch_ratio * held))
	{
		e.neckDown = down;
		e.neckGroove = groove;
		e.neckNames = names;
	}
}

/* once per 100 ms block: the sharpest grid and the groove name, kept for
 * the view. The name's memory (hysteresis) moves with the audio, never with
 * how often a view is asked for, so a snapshot changes nothing */
export function engine_neck_update(e: t_engine): void
{
	/* 1. nothing to name before a tempo locks */
	if (!e.neck.length || !Number.isFinite(e.bpmLocked))
	{
		e.neckShown = null;
		return;
	}
	/* 2. the sharpest grid, folded; the namer sees the raw energies and the
	 * shown answer, read on this fold */
	const steps = e.neckSteps, R = steps * NECK_SUB;

	e.neckOff = engine_neck_offset(e);
	const off = e.neckOff;
	const energy = engine_neck_fold(e, off);
	const prev = Number.isFinite(e.neckDown)
		? {
			groove: e.neckGroove,
			rot: engine_neck_step(e.neckDown, off, steps),
		}
		: undefined;
	/* 3. the groove and the downbeat, shown once they hold. The grid's
	 * step 0 is a beat of the tempo (engine_neck_grid), so the bar is
	 * tried from the beats only: the hand and the beat agree */
	const named = theory_name_groove(energy, steps, prev, NECK_TUNE.beat);
	const rot = engine_down_rot(e, named.rot, off);

	engine_neck_vote(e, named.groove,
		engine_mod(rot * NECK_SUB - off, R), named.names);
	const r = engine_neck_step(e.neckDown, off, steps);
	/* 4. each layer 0..1 from the downbeat, with its lit steps */
	const bands = energy.map((a) =>
	{
		const x = engine_neck_scale(a);

		return x.map((_, k) => x[(k + r) % steps]);
	});

	e.neckShown = {
		steps,
		bands,
		active: bands.map(engine_neck_lit),
		names: e.neckNames,
		groove: e.neckGroove,
		rot: r,
	};
}

/* the necklace as the page draws it, or null before a tempo is locked; it
 * reads the engine and writes nothing */
export function engine_neck_view(e: t_engine): t_neck | null
{
	const shown = e.neckShown;

	/* 1. nothing named yet, no tempo, or a new bar length since */
	if (!shown || !e.neck.length || !Number.isFinite(e.bpmLocked)
		|| shown.steps !== e.neckSteps)
		return null;
	/* 2. where in the bar we are now */
	const steps = shown.steps;
	const bar = (steps / 4) * e.neckP;
	const pos0 = e.neckAnchor
		+ ((shown.rot - e.neckOff / NECK_SUB) * bar) / steps;
	const since_bar = engine_mod(e.oCount - 1 + ONSET_BACK - pos0, bar)
		/ ORATE;

	return {
		steps,
		bands: shown.bands,
		active: shown.active,
		names: shown.names,
		groove: shown.groove,
		sinceBar: since_bar,
		barS: bar / ORATE,
	};
}
