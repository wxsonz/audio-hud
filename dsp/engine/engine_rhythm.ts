// Onset function, tempo votes, beat grid, swing, meter and the rhythm
// necklace.
// Moved from dsp.ts lines 179-186 (vote constants), 543-625 and 775-917.
import
{
	BPM_MAX, BPM_MIN, NB, NECK_SUB, OLEN, ORATE, PRIOR, RATE,
} from "../../shared/index.ts";
import type { t_neck } from "../../shared/index.ts";
import { lib_clamp, lib_lufs, lib_mean } from "../../lib/index.ts";
import type { t_fft } from "../fft/index.ts";
import { theory_name_necklace } from "../theory/index.ts";
import type { t_engine } from "./engine_state.ts";

/* per 0.5 s update: about 7 s of memory */
const VOTE_DECAY = 0.93;
/* a challenger must win 2 s straight, by 15% */
const SWITCH_UPDATES = 4;
const SWITCH_MARGIN = 1.15;

/* Spectral flux of the 2048 log spectrum (bins up to 11 kHz): the onset
 * function for tempo and beats. The caller runs the slow tick after it. */
export function engine_onset_frame(e: t_engine, f2: t_fft, total: number): void
{
	/* 1. flux of the log spectrum, split below 150 Hz, below 2 kHz, above */
	const K = Math.round(11000 / (RATE / f2.n));
	const floor = Math.max(1e-12, (total / f2.half) * 1e-4);
	let flux = 0, fl = 0, fm = 0, fh = 0;

	for (let k = 2; k <= K; k++)
	{
		const L = 10 * Math.log10(f2.pSum[k] + floor);

		if (e.prevLogOk)
		{
			const d = L - e.prevLog[k];

			if (d > 0)
			{
				flux += d;
				if (k <= 6)
					fl += d;
				else if (k <= 85)
					fm += d;
				else
					fh += d;
			}
		}
		e.prevLog[k] = L;
	}
	/* 2. the onset value, the necklace, the stream to the page */
	const v = e.prevLogOk ? Math.min(20, flux / (K - 1)) : 0;
	const ok = e.prevLogOk;

	e.prevLogOk = true;
	e.onset[e.oCount++ % OLEN] = v;
	if (ok)
		engine_neck_add(e, fl / 5, fm / 79, fh / Math.max(1, K - 85));
	e.odfOut.push(v);
	if (e.odfOut.length > 1000)
		e.odfOut.splice(0, e.odfOut.length - 1000);
}

/* Rhythm necklace: each layer's onset energy folded into the steps of one
 * bar, continuously (about 8 s of memory). */
function engine_neck_add(e: t_engine, lo: number, mid: number, hi: number): void
{
	/* 1. needs a locked tempo; a new period, grid or first call restarts */
	const bpm = e.bpmLocked;

	if (!Number.isFinite(bpm))
		return;
	const steps = e.meter === 3 ? 12 : 16, P = (60 * ORATE) / bpm;

	if (P !== e.neckP || steps !== e.neckSteps || !e.neck.length)
	{
		e.neckP = P;
		e.neckSteps = steps;
		e.neckRot = 0;
		const on_beat = Number.isFinite(e.beatFrame);

		e.neckAnchor = on_beat ? e.beatFrame : e.oCount - 1;
		e.neck = [0, 1, 2].map(() => new Float64Array(steps * NECK_SUB));
	}
	/* 2. Kept at NECK_SUB bins per step: the beat tracker's phase is rarely
	 * exact, and folding straight onto the 16 steps splits every hit across
	 * two neighbours; neck_view picks the sub-step offset that makes the
	 * pattern sharpest. */
	const R = steps * NECK_SUB, bar = (steps / 4) * P;
	const pos = (((e.oCount - 1 - e.neckAnchor) % bar) + bar) % bar;
	const st = Math.floor((pos / bar) * R) % R;
	const dec = Math.exp(-1 / (ORATE * 8)), v = [lo, mid, hi];

	for (let b = 0; b < 3; b++)
	{
		const a = e.neck[b];

		for (let k = 0; k < R; k++)
			a[k] *= dec;
		a[st] += v[b];
	}
}

/* fold the fine necklace onto `steps` steps, each step a window of NECK_SUB
 * bins starting `off` bins early */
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

/* step 0 = a strongest kick step; between equal kicks prefer the one without
 * snare (beat 1 rarely has it); keep the current rotation while it is still a
 * candidate, so the picture doesn't spin */
function engine_neck_rotation(e: t_engine, norm: number[][]): void
{
	/* 1. the kick steps within 10% of the strongest */
	const low = norm[0], mx = Math.max(...low), cand: number[] = [];

	for (let k = 0; k < e.neckSteps; k++)
	{
		if (low[k] >= 0.9 * mx)
			cand.push(k);
	}
	/* 2. the one with the least snare and hat, unless the old one stands */
	if (cand.includes(e.neckRot))
		return;
	let bv = Infinity;

	for (const k of cand)
	{
		const v = norm[1][k] + norm[2][k];

		if (v < bv)
		{
			bv = v;
			e.neckRot = k;
		}
	}
}

/* the necklace as the page draws it, or null before a tempo is locked */
export function engine_neck_view(e: t_engine): t_neck | null
{
	if (!e.neck.length || !Number.isFinite(e.bpmLocked))
		return null;
	/* 1. the sharpest grid, each layer scaled to 0..1 */
	const steps = e.neckSteps;
	const best_off = engine_neck_offset(e);

	e.neckOff = best_off;
	const norm = engine_neck_fold(e, best_off).map((a) =>
	{
		let lo = Infinity, hi = -Infinity;

		for (const x of a)
		{
			lo = Math.min(lo, x);
			hi = Math.max(hi, x);
		}
		return Array.from(a, (x) => (hi > lo ? (x - lo) / (hi - lo) : 0));
	});
	/* 2. rotate so that step 0 is the kick, list each layer's hits */
	engine_neck_rotation(e, norm);
	const r = e.neckRot;
	const bands = norm.map((a) => a.map((_, k) => a[(k + r) % steps]));
	const active = bands.map((a) =>
	{
		const mu = a.reduce((x, y) => x + y, 0) / steps;

		return a.map((x, k) => (x >= 0.55 && x > mu + 0.15 ? k : -1))
			.filter((k) => k >= 0);
	});
	/* 3. where in the bar we are now */
	const bar = (steps / 4) * e.neckP;
	const pos0 = e.neckAnchor + ((r - e.neckOff / NECK_SUB) * bar) / steps;
	const since_bar = ((((e.oCount - 1 - pos0) % bar) + bar) % bar) / ORATE;

	return {
		steps,
		bands,
		active,
		...theory_name_necklace(active, steps),
		sinceBar: since_bar,
		barS: bar / ORATE,
	};
}

/* detrended onset function of the last `len` frames (local mean removed,
 * half-wave rectified) */
function engine_odf_window(e: t_engine, len: number): Float64Array
{
	/* 1. the frames and their running sum */
	const x = new Float64Array(len), cs = new Float64Array(len + 1);

	for (let i = 0; i < len; i++)
	{
		x[i] = e.onset[(e.oCount - len + i) % OLEN];
		cs[i + 1] = cs[i] + x[i];
	}
	/* 2. minus the mean of 17 frames around each */
	const y = new Float64Array(len);

	for (let i = 0; i < len; i++)
	{
		const a = Math.max(0, i - 8), b = Math.min(len, i + 9);

		y[i] = Math.max(0, x[i] - (cs[b] - cs[a]) / (b - a));
	}
	return y;
}

/* autocorrelation of x at a fractional lag */
function engine_ac_at(ac: Float64Array, lag: number): number
{
	const i = Math.floor(lag), u = lag - i;

	return ac[i] * (1 - u) + ac[i + 1] * u;
}

/* tempo score per whole BPM, or null while the onset function is too short
 * or flat */
function engine_tempo_scores(e: t_engine): Float64Array | null
{
	/* 1. first guess after 4 s, full 8 s window once available */
	const len = Math.min(e.oCount, OLEN);

	if (len < ORATE * 4)
		return null;
	const x = engine_odf_window(e, len), m = lib_mean(x);
	let e0 = 0;

	for (let i = 0; i < len; i++)
	{
		x[i] -= m;
		e0 += x[i] * x[i];
	}
	if (e0 < 1e-6)
		return null;
	/* 2. autocorrelation up to twice the slowest period */
	const max_lag = Math.ceil(((60 * ORATE) / BPM_MIN) * 2) + 2;
	const ac = new Float64Array(max_lag + 2);

	for (let l = 1; l <= max_lag; l++)
	{
		let s = 0;

		for (let i = 0; i + l < len; i++)
			s += x[i] * x[i + l];
		ac[l] = s / e0;
	}
	/* 3. Comb over the metrical ladder: the beat, its half-bar AND its
	 * subdivision must agree. The subdivision term rejects cross-rhythms: a
	 * tresillo's dotted-eighth stream (3+3+2) repeats every 3 sixteenths but
	 * has nothing at half that spacing, while a real beat carries its eighths
	 * (hot jazz / tango / samba trap). */
	const s = new Float64Array(NB);

	for (let i = 0; i < NB; i++)
	{
		const lag = (60 * ORATE) / (BPM_MIN + i);
		const sum = engine_ac_at(ac, lag) + 0.5 * engine_ac_at(ac, 2 * lag)
			+ 0.5 * engine_ac_at(ac, lag / 2);

		s[i] = Math.max(0, sum) / 2;
	}
	return s;
}

/* quiet: the whole last half second is silent (a 100 ms gap between hits is
 * not silence). After 3 s of it, forget the song so the next one starts
 * fresh. */
function engine_tempo_quiet(e: t_engine): void
{
	/* 1. count the silence; after 3 s forget everything */
	e.silentFor += 0.5;
	if (e.silentFor < 3 || e.oCount <= 0)
		return;
	e.votes.fill(0);
	e.onset.fill(0);
	e.oCount = 0;
	e.prevLogOk = false;
	e.pickedTo = 0;
	e.bpmLocked = NaN;
	e.bpmRaw = NaN;
	e.challengeN = 0;
	e.challenger = NaN;
	e.beatFrame = NaN;
	e.neckP = NaN;
}

/* the raw tempo of this update: the best prior-weighted score, refined by a
 * parabola through its neighbours */
function engine_tempo_raw(e: t_engine, s: Float64Array): void
{
	/* 1. the best prior-weighted score */
	let rb = 0, rs = -1;

	for (let i = 0; i < NB; i++)
	{
		if (s[i] * PRIOR[i] > rs)
		{
			rs = s[i] * PRIOR[i];
			rb = i;
		}
	}
	/* 2. the parabola through its neighbours */
	const a = rb > 0 ? s[rb - 1] * PRIOR[rb - 1] : rs;
	const c = rb < NB - 1 ? s[rb + 1] * PRIOR[rb + 1] : rs;
	const den = a - 2 * rs + c;
	const off = den !== 0 ? lib_clamp((0.5 * (a - c)) / den, -0.5, 0.5) : 0;

	e.bpmRaw = BPM_MIN + rb + off;
	e.bpmRawConf = s[rb];
	e.rawHist.push(e.bpmRaw);
	if (e.rawHist.length > 16)
		e.rawHist.shift();
}

/* decay and add the votes; lock the first tempo, or switch to a challenger
 * that has won several updates straight by a margin */
function engine_tempo_lock(e: t_engine, s: Float64Array): void
{
	/* 1. votes and the current winner */
	for (let i = 0; i < NB; i++)
		e.votes[i] = e.votes[i] * VOTE_DECAY + s[i];
	const score = (b: number): number =>
		e.votes[b - BPM_MIN] * PRIOR[b - BPM_MIN];
	let wb = BPM_MIN, ws = -1;

	for (let b = BPM_MIN; b <= BPM_MAX; b++)
	{
		if (score(b) > ws)
		{
			ws = score(b);
			wb = b;
		}
	}
	/* 2. lock, challenge or hold */
	if (!Number.isFinite(e.bpmLocked))
	{
		if (e.bpmRawConf > 0.1)
			e.bpmLocked = wb;
		return;
	}
	if (wb === e.bpmLocked)
	{
		e.challengeN = 0;
		return;
	}
	if (wb === e.challenger)
		e.challengeN++;
	else
	{
		e.challenger = wb;
		e.challengeN = 1;
	}
	if (e.challengeN >= SWITCH_UPDATES
		&& score(wb) > SWITCH_MARGIN * score(e.bpmLocked))
	{
		e.bpmLocked = wb;
		e.challengeN = 0;
	}
}

/* every 0.5 s: vote on the tempo */
export function engine_update_tempo(e: t_engine): void
{
	/* 1. silence */
	let loud = 0;

	for (let i = Math.max(0, e.sub.length - 5); i < e.sub.length; i++)
		loud = Math.max(loud, e.sub[i]);
	if (lib_lufs(loud) < -60)
	{
		engine_tempo_quiet(e);
		return;
	}
	e.silentFor = 0;
	/* 2. score, raw tempo, votes */
	const s = engine_tempo_scores(e);

	if (!s)
		return;
	engine_tempo_raw(e, s);
	engine_tempo_lock(e, s);
}

/* beat grid: where in the period the onsets line up */
export function engine_update_beat(e: t_engine): void
{
	/* 1. needs a tempo and 4 s of onsets */
	const bpm = e.bpmLocked;

	if (!Number.isFinite(bpm) || e.oCount < ORATE * 4)
	{
		e.beatFrame = NaN;
		return;
	}
	/* 2. the phase whose beats collect the most onset energy */
	const P = (60 * ORATE) / bpm, span = ORATE * 4, o = e.onset;
	let best = 0, best_s = -1;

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
	e.beatFrame = e.oCount - 1 - best;
	/* 3. keep the bar grid on the beat (shift < half a beat) */
	if (Number.isFinite(e.neckAnchor) && e.neckP > 0)
	{
		let d = (((e.beatFrame - e.neckAnchor) % e.neckP) + e.neckP) % e.neckP;

		if (d > e.neckP / 2)
			d -= e.neckP;
		e.neckAnchor += d;
	}
}

/* onset picking: local max over +-3 frames, above mean + 1 sigma of the
 * surrounding second; then the rate of the last second */
function engine_pick_onsets(e: t_engine): void
{
	/* 1. new local maxima since the last pick */
	const o = e.onset, n = e.oCount;
	const from = Math.max(e.pickedTo, n - OLEN + 100, 100), to = n - 4;

	for (let t = from; t <= to; t++)
	{
		const v = o[t % OLEN];

		if (v < 0.5)
			continue;
		let is_max = true;

		for (let d = -3; d <= 3 && is_max; d++)
		{
			if (d && o[(t + d) % OLEN] > v)
				is_max = false;
		}
		if (!is_max)
			continue;
		let s = 0, s2 = 0;

		for (let i = t - 94; i <= t + 3; i++)
		{
			const x = o[i % OLEN];

			s += x;
			s2 += x * x;
		}
		const m = s / 98, sd = Math.sqrt(Math.max(0, s2 / 98 - m * m));

		if (v > m + sd)
			e.onsetTimes.push(t / ORATE);
	}
	e.pickedTo = Math.max(e.pickedTo, to + 1);
	/* 2. keep 4 s, count the last second */
	const now = n / ORATE;

	while (e.onsetTimes.length && e.onsetTimes[0] < now - 4)
		e.onsetTimes.shift();
	let last1 = 0;

	for (const t of e.onsetTimes)
	{
		if (t >= now - 1)
			last1++;
	}
	if (last1 > e.onsetPeak)
		e.onsetPeak = last1;
}

/* swing (8ths): where the off-beat onset energy sits inside the beat, folded
 * over the last 8 s */
function engine_swing(e: t_engine, P: number): void
{
	/* 1. fold the last 8 s of onsets onto one beat in 24 bins */
	const o = e.onset, n = e.oCount, hist = new Float64Array(24);

	for (let t = n - OLEN; t < n; t++)
	{
		const pos = ((((t - e.beatFrame) % P) + P) % P) / P;

		hist[Math.min(23, Math.floor(pos * 24))] += o[t % OLEN];
	}
	/* 2. the strongest bin, and the strongest off-beat bin */
	let hmax = 0, omax = 0, ob = 9;

	for (let i = 0; i < 24; i++)
	{
		if (hist[i] > hmax)
			hmax = hist[i];
	}
	for (let i = 9; i <= 19; i++)
	{
		if (hist[i] > omax)
		{
			omax = hist[i];
			ob = i;
		}
	}
	if (omax < 0.25 * hmax)
	{
		e.swing = NaN;
		return;
	}
	/* 3. its position within the beat, refined by a parabola */
	const a = hist[ob - 1], c = hist[ob + 1], den = a - 2 * omax + c;
	const d = den !== 0 ? lib_clamp((0.5 * (a - c)) / den, -0.5, 0.5) : 0;

	e.swing = ((ob + 0.5 + d) / 24) * 100;
}

/* meter: does the onset function repeat every 3 or every 4 beats? */
function engine_meter(e: t_engine, P: number): void
{
	/* 1. the detrended onset function of 8 s, zero mean */
	const len = OLEN, x = engine_odf_window(e, len), m = lib_mean(x);
	let e0 = 0;

	for (let i = 0; i < len; i++)
	{
		x[i] -= m;
		e0 += x[i] * x[i];
	}
	/* 2. autocorrelation at a fractional lag */
	const ac_at = (lag: number): number =>
	{
		let s = 0;
		const l0 = Math.floor(lag), u = lag - l0;

		for (let i = 0; i + l0 + 1 < len; i++)
			s += x[i] * (x[i + l0] * (1 - u) + x[i + l0 + 1] * u);
		return s / (e0 || 1);
	};

	/* 3. most music is 4/4: 3 has to win clearly */
	if (4 * P < len - 50)
		e.meter = ac_at(3 * P) > ac_at(4 * P) * 1.3 ? 3 : 4;
}

/* onset rate, swing and meter */
export function engine_rhythm_extras(e: t_engine): void
{
	engine_pick_onsets(e);
	const bpm = e.bpmLocked;

	if (!Number.isFinite(bpm) || !Number.isFinite(e.beatFrame)
		|| e.oCount < OLEN)
	{
		e.swing = NaN;
		return;
	}
	const P = (60 * ORATE) / bpm;

	engine_swing(e, P);
	engine_meter(e, P);
}
