// Onset function, tempo votes, swing and meter. The beat grid is in
// engine_beat.ts, the necklace that the onset frame also feeds in
// engine_necklace.ts.
import
{
	BPM_MAX, BPM_MIN, NB, OLEN, ORATE, PRIOR, RATE,
} from "../../shared/index.ts";
import { lib_clamp, lib_lufs, lib_mean } from "../../lib/index.ts";
import type { t_fft } from "../fft/index.ts";
import { engine_beat_fold } from "./engine_beat.ts";
import { engine_neck_clear, engine_neck_frame } from "./engine_necklace.ts";
import { engine_bpm_exact } from "./engine_state.ts";
import type { t_engine } from "./engine_state.ts";

/* per 0.5 s update: about 7 s of memory */
const VOTE_DECAY = 0.93;
/* a challenger must win 2 s straight, by 15% */
const SWITCH_UPDATES = 4;
const SWITCH_MARGIN = 1.15;
/* Tunables of the meter (FLOW-4). A bar of 3 repeats every 3 and every 6
 * beats, a bar of 4 every 2 (the half bar) and every 4: the guess is 3 when
 * the autocorrelations at 3 and 6 beats together are `ratio` times those at
 * 2 and 4, added over the onset function and the kick band's (hats on every
 * beat make all lags of the first alike; the kick marks the bar).
 * The old test (3 against 4 beats of the onset function, 1.3 times, lags
 * between two frames read by a straight line, which halves a sharp peak)
 * called 4-beat bars a 3 in 24 % of the views of the 52 charted songs
 * (docs/TRUTH-SET.md) and read a plain waltz as 4.
 * `spans`: the guess is read over the last 9 and the last 14 beats, and is
 * 3 when both say so. Read over the whole 8 s ring it found a run of 3-beat
 * bars only after 8 s of it; the runs of the charted songs last 11 to 15 s.
 * Once such a run is 4 s old the meter is 3 in 74 % of the views (8 s ring,
 * hold 6: 60 %), and 4-beat bars are called 3 in 114 views of 9955 (151).
 * Tried in the engine: holds of 3 to 6, ratios of 1.3 to 1.5, a third span
 * of 24 beats. A hold of 4 finds 81 % and calls 181 views a 3; a ratio of
 * 1.4 calls 120 but reads a plain waltz at 150 BPM as 4 for seconds.
 * `hold_3`, `hold_4`: the guess (every 0.5 s) must hold this many updates
 * before the meter becomes 3, or 4 again. */
export const METER_TUNE =
{
	ratio: 1.3,
	spans: [9, 14],
	hold_3: 5,
	hold_4: 6,
} as const;

/* Spectral flux of the 2048 log spectrum (bins up to 11 kHz): the onset
 * function for tempo and beats, then the necklace's own drum-band flux. The
 * caller runs the slow tick after it. */
export function engine_onset_frame(e: t_engine, f2: t_fft, total: number): void
{
	/* 1. flux of the log spectrum */
	const K = Math.round(11000 / (RATE / f2.n));
	const floor = Math.max(1e-12, (total / f2.half) * 1e-4);
	let flux = 0;

	for (let k = 2; k <= K; k++)
	{
		const L = 10 * Math.log10(f2.pSum[k] + floor);

		if (e.prevLogOk)
		{
			const d = L - e.prevLog[k];

			if (d > 0)
				flux += d;
		}
		e.prevLog[k] = L;
	}
	/* 2. the onset value, the necklace, the stream to the page */
	const v = e.prevLogOk ? Math.min(20, flux / (K - 1)) : 0;

	e.prevLogOk = true;
	e.onset[e.oCount++ % OLEN] = v;
	engine_beat_fold(e, v);
	engine_neck_frame(e, f2, total);
	e.odfOut.push(v);
	if (e.odfOut.length > 1000)
		e.odfOut.splice(0, e.odfOut.length - 1000);
}

/* detrended onset function of the last `len` frames (local mean removed,
 * half-wave rectified) */
function engine_odf_window(
	e: t_engine, len: number, ring: Float64Array = e.onset): Float64Array
{
	/* 1. the frames and their running sum */
	const x = new Float64Array(len), cs = new Float64Array(len + 1);

	for (let i = 0; i < len; i++)
	{
		x[i] = ring[(e.oCount - len + i) % OLEN];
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

/* Tunables of the exact period (FLOW-4). The votes are per whole BPM and
 * read an autocorrelation whose lags are whole frames (10.7 ms): at 186 BPM
 * the nearest lags are 187.5 and 181.5 BPM, so the lock sat up to 1 % off
 * the tempo (185 for 186, 180 for 178) and the beats of the last 4 s were
 * placed 30 to 50 ms off. A comb of the exact period over the same 8 s reads
 * it within 0.05 % in 9 of 10 views of the 52 charted songs of
 * docs/TRUTH-SET.md (the old reading within 0.71 %).
 * `span`: the search is this share either side of the lock; `step`: its
 * resolution, as a share; `hist`: the reading is the median of this many
 * updates (8 s). */
export const PERIOD_TUNE =
{
	span: 0.02,
	step: 0.0005,
	hist: 16,
} as const;

/* How sharply the frames `y` line up every `P` frames (P need not be whole):
 * the mean, over every phase in steps of half a frame, of the squared mean
 * onset value on that phase's beats. A period a little off lets the beats
 * drift across the phases and flattens it. */
function engine_comb(y: Float64Array, P: number): number
{
	const n = y.length;
	let sum = 0, count = 0;

	/* 1. every phase: the mean onset value on its beats, each read on a
	 * straight line between the two frames around it */
	for (let ph = 0; ph < P; ph += 0.5)
	{
		let s = 0, c = 0;

		for (let t = n - 1 - ph; t >= 0; t -= P)
		{
			const i = Math.floor(t), u = t - i;

			s += y[i] * (1 - u) + (i + 1 < n ? y[i + 1] * u : 0);
			c++;
		}
		sum += (s / c) * (s / c);
		count++;
	}
	/* 2. the mean of the squares */
	return sum / count;
}

/* the exact tempo: the period near the lock whose comb is sharpest, as the
 * median of the last PERIOD_TUNE.hist readings */
function engine_tempo_fine(e: t_engine): void
{
	/* 1. needs a lock; a lock somewhere else starts the readings over */
	const lock = e.bpmLocked, len = Math.min(e.oCount, OLEN);

	if (!Number.isFinite(lock) || len < ORATE * 4)
	{
		e.bpmFine = NaN;
		e.fineHist = [];
		return;
	}
	if (Math.abs(lock / e.fineLock - 1) > PERIOD_TUNE.span)
		e.fineHist = [];
	e.fineLock = lock;
	/* 2. the sharpest comb within `span` of the lock */
	const y = engine_odf_window(e, len);
	const steps = Math.round(PERIOD_TUNE.span / PERIOD_TUNE.step);
	let best = lock, best_s = -1;

	for (let k = -steps; k <= steps; k++)
	{
		const bpm = lock * (1 + k * PERIOD_TUNE.step);
		const s = engine_comb(y, (60 * ORATE) / bpm);

		if (s > best_s)
		{
			best_s = s;
			best = bpm;
		}
	}
	/* 3. the median of the last readings */
	e.fineHist.push(best);
	if (e.fineHist.length > PERIOD_TUNE.hist)
		e.fineHist.shift();
	e.bpmFine = [...e.fineHist].sort((a, b) => a - b)[e.fineHist.length >> 1];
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
	e.onsetLow.fill(0);
	e.oCount = 0;
	e.prevLogOk = false;
	e.pickedTo = 0;
	/* the onset times are on the clock that just restarted */
	e.onsetTimes = [];
	e.bpmLocked = NaN;
	e.bpmFine = NaN;
	e.fineHist = [];
	e.bpmRaw = NaN;
	e.challengeN = 0;
	e.challenger = NaN;
	e.beatFrame = NaN;
	e.beatAnchor = NaN;
	engine_neck_clear(e);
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
	/* 2. score, raw tempo, votes, the exact period */
	const s = engine_tempo_scores(e);

	if (!s)
		return;
	engine_tempo_raw(e, s);
	engine_tempo_lock(e, s);
	engine_tempo_fine(e);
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

		/* of equal neighbours (a hit out of silence fills the onset value's
		 * range for two frames) only the first is the onset */
		for (let d = -3; d <= 3 && is_max; d++)
		{
			const x = o[(t + d) % OLEN];

			if (d && (d < 0 ? x >= v : x > v))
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

/* How well the detrended frames `x` repeat every `beats` beats of `P`
 * frames: their autocorrelation per sample of the overlap (a longer lag has
 * fewer samples to add up), the larger of the two whole lags around the
 * fractional one (a straight line between them halves a sharp peak). A lag
 * that leaves under 20 frames of overlap adds nothing. */
function engine_repeat(x: Float64Array, P: number, beats: number[]): number
{
	/* 1. zero mean */
	const len = x.length, m = lib_mean(x);
	let e0 = 0, sum = 0;

	for (let i = 0; i < len; i++)
	{
		x[i] -= m;
		e0 += x[i] * x[i];
	}
	if (e0 < 1e-9)
		return 0;
	/* 2. each lag */
	const ac_at = (lag: number): number =>
	{
		let s = 0;

		if (lag > len - 20)
			return 0;
		for (let i = 0; i + lag < len; i++)
			s += x[i] * x[i + lag];
		return (s / e0) * (len / (len - lag));
	};

	for (const b of beats)
		sum += Math.max(ac_at(Math.floor(b * P)), ac_at(Math.ceil(b * P)));
	return sum;
}

/* the last `span` beats repeat like a bar of 3: the autocorrelations at 3
 * and 6 beats against those at 2 and 4, in the onset function and in the
 * kick band */
function engine_meter_three(e: t_engine, P: number, span: number): boolean
{
	const len = Math.min(OLEN, Math.round(span * P));
	const all = engine_odf_window(e, len);
	const low = engine_odf_window(e, len, e.onsetLow);
	const three = engine_repeat(all, P, [3, 6]) + engine_repeat(low, P, [3, 6]);
	const four = engine_repeat(all, P, [2, 4]) + engine_repeat(low, P, [2, 4]);

	return three > 0 && three > Math.max(0, four) * METER_TUNE.ratio;
}

/* meter: do the onsets repeat like a bar of 3 or like a bar of 4? */
function engine_meter(e: t_engine, P: number): void
{
	/* 1. the two bars over each span */
	if (6 * P >= OLEN - 50)
		return;
	const is_3 = METER_TUNE.spans.every((n) => engine_meter_three(e, P, n));
	/* 2. most music is 4/4: 3 has to win clearly in every span, and the
	 * other meter has to win some updates in a row (a change restarts the
	 * necklace) */
	const guess = is_3 ? 3 : 4;
	const hold = guess === 3 ? METER_TUNE.hold_3 : METER_TUNE.hold_4;

	e.meterCandN = guess === e.meter ? 0 : e.meterCandN + 1;
	if (e.meterCandN >= hold)
	{
		e.meter = guess;
		e.meterCandN = 0;
	}
}

/* onset rate, swing and meter */
export function engine_rhythm_extras(e: t_engine): void
{
	engine_pick_onsets(e);
	const bpm = engine_bpm_exact(e);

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
