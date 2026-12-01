// Chroma, tuning, bass note, chord steps, key, progression and mode; and the
// 0.5 s tick that runs the slow readings.
// Moved from dsp.ts lines 187-188, 667-774 and 919-941.
import { HOP, NOTES, RATE } from "../../shared/index.ts";
import { lib_clamp, lib_ease } from "../../lib/index.ts";
import type { t_fft } from "../fft/index.ts";
import
{
	theory_best_chord, theory_find_loop, theory_match_progression,
	theory_mode_of, theory_roman_of, theory_triad_class,
} from "../theory/index.ts";
import type { t_token } from "../theory/index.ts";
import
{
	engine_rhythm_extras, engine_update_beat, engine_update_tempo,
} from "./engine_rhythm.ts";
import type { t_engine, t_key_now } from "./engine_state.ts";

/* Krumhansl-Schmuckler key profiles */
const KS_MAJ = [
	6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const KS_MIN = [
	6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
];

/* pitch class of each bin of the 8192 spectrum, for a tuning in cents */
export function engine_retune(e: t_engine, cents: number): void
{
	/* 1. the reference pitch for this tuning */
	e.pcTune = cents;
	const df = RATE / 8192, ref = 440 * 2 ** (cents / 1200);

	/* 2. the pitch class of every bin from 100 Hz to 5 kHz */
	for (let k = 0; k <= 4096; k++)
	{
		const f = k * df;

		if (f < 100 || f > 5000)
		{
			e.pcOfBin[k] = -1;
			continue;
		}
		const semis = Math.round(12 * Math.log2(f / ref));

		e.pcOfBin[k] = ((semis % 12) + 12 + 9) % 12;
	}
}

/* the tuning in cents from the circular mean of the peak deviations */
export function engine_tune(e: t_engine): number
{
	if (!e.tuneN)
		return 0;
	return (100 / (2 * Math.PI)) * Math.atan2(e.tuneIm, e.tuneRe);
}

/* parabolic offset (in bins, -0.5..0.5) of the peak at bin k of power p */
function engine_peak_offset(p: Float64Array, k: number): number
{
	const la = Math.log(p[k - 1] + 1e-30);
	const lb = Math.log(p[k] + 1e-30);
	const lc = Math.log(p[k + 1] + 1e-30);
	const den = la - 2 * lb + lc;

	return den !== 0 ? lib_clamp((0.5 * (la - lc)) / den, -0.5, 0.5) : 0;
}

/* tuning: deviation of spectral peaks (200-2000 Hz) from the 12-TET grid,
 * as a weighted circular mean */
function engine_pitch_tuning(e: t_engine, p: Float64Array, dt: number): void
{
	/* 1. peaks above 1/1000 of the strongest */
	const df = RATE / 8192;
	let pmax = 0;

	for (let k = 34; k <= 342; k++)
	{
		if (p[k] > pmax)
			pmax = p[k];
	}
	let re = 0, im = 0, wsum = 0;

	for (let k = 35; k <= 341; k++)
	{
		const b = p[k];

		if (b < pmax * 1e-3 || b <= p[k - 1] || b < p[k + 1])
			continue;
		const d = engine_peak_offset(p, k);
		const cents = 1200 * Math.log2(((k + d) * df) / 440);
		const dev = cents - 100 * Math.round(cents / 100);
		const w = Math.sqrt(b);

		re += w * Math.cos((2 * Math.PI * dev) / 100);
		im += w * Math.sin((2 * Math.PI * dev) / 100);
		wsum += w;
	}
	/* 2. smooth it in; retune the bins when it drifted over 4 cents */
	if (wsum <= 0)
		return;
	const at = lib_ease(dt, 6);

	e.tuneRe += (re / wsum - e.tuneRe) * at;
	e.tuneIm += (im / wsum - e.tuneIm) * at;
	e.tuneN++;
	const t = engine_tune(e);

	if (Math.abs(t - e.pcTune) > 4)
		engine_retune(e, t);
}

/* bass note: strongest peak 30-250 Hz, if it stands out */
function engine_pitch_bass(e: t_engine, p: Float64Array): void
{
	/* 1. the strongest local peak */
	const df = RATE / 8192;
	let kb = -1, pb = 0;

	for (let k = 6; k <= 43; k++)
	{
		if (p[k] > pb && p[k] >= p[k - 1] && p[k] >= p[k + 1])
		{
			pb = p[k];
			kb = k;
		}
	}
	/* 2. it counts when it holds 2% of the total power */
	let tot = 0;

	for (let k = 1; k <= 4096; k++)
		tot += p[k];
	if (kb > 0 && pb > tot * 0.02)
		e.bassHz = (kb + engine_peak_offset(p, kb)) * df;
}

/* chroma, tuning and bass note from the 8192 spectrum */
export function engine_pitch(e: t_engine, f8: t_fft): void
{
	/* 1. fold the bins 17..854 onto the 12 pitch classes */
	const dt = (4 * HOP) / RATE, p = f8.pSum;
	const ct = e.chromaTmp;

	ct.fill(0);
	for (let k = 17; k <= 854; k++)
	{
		const pc = e.pcOfBin[k];

		if (pc >= 0)
			ct[pc] += Math.sqrt(p[k]);
	}
	let mx = 0;

	for (let i = 0; i < 12; i++)
	{
		if (ct[i] > mx)
			mx = ct[i];
	}
	mx = mx || 1;
	/* 2. fast chroma (chords), slow chroma (key), whole-track profile */
	const af = lib_ease(dt, 0.4), as = lib_ease(dt, 10);

	for (let i = 0; i < 12; i++)
	{
		e.chromaFast[i] += (ct[i] / mx - e.chromaFast[i]) * af;
		e.chromaSlow[i] += (ct[i] / mx - e.chromaSlow[i]) * as;
		e.chromaTrack[i] += ct[i] / mx;
	}
	/* 3. tuning and bass */
	engine_pitch_tuning(e, p, dt);
	engine_pitch_bass(e, p);
}

/* every 8th hop: the best chord of the fast chroma; a chord held for about
 * 0.5 s joins the history */
export function engine_chord_step(e: t_engine): void
{
	/* 1. the chord, read against the key once it is sure enough */
	const [k, ks, kr, km] = e.keyNow;
	const key = k && ks >= 0.5 ? [kr, km] as [number, boolean] : undefined;
	const c = theory_best_chord(e.chromaFast, key);

	e.chordNow = c;
	const name = c.score > 0.6 ? c.name : "";

	if (name === e.chordCand)
		e.chordCandN++;
	else
	{
		e.chordCand = name;
		e.chordCandN = 1;
	}
	if (!name || e.chordCandN !== 6 || e.chords[e.chords.length - 1] === name)
		return;
	/* 2. A -> brief B -> A again: B was a misread (relative chord, melody
	 * note), not a change; drop it instead of logging A twice */
	const h = e.progHist, t = e.n / RATE - 0.5, L = h.length;

	if (L >= 2 && h[L - 2].name === name && t - h[L - 1].t < 0.8
		&& h[L - 1].t - h[L - 2].t > 2 * (t - h[L - 1].t))
	{
		/* chords and progHist are pushed together, so both now end on A */
		h.pop();
		e.chords.pop();
		return;
	}
	/* 3. log it */
	e.chords.push(name);
	if (e.chords.length > 4)
		e.chords.shift();
	e.progHist.push({ name, root: c.root, q: c.q, t });
	if (e.progHist.length > 12)
		e.progHist.shift();
}

/* correlation of the slow chroma, rotated by r, with a key profile */
function engine_key_corr(cs: Float64Array, prof: number[], r: number): number
{
	/* 1. the means */
	let mx = 0, mp = 0;

	for (let i = 0; i < 12; i++)
	{
		mx += cs[(i + r) % 12];
		mp += prof[i];
	}
	mx /= 12;
	mp /= 12;
	/* 2. Pearson correlation */
	let sxy = 0, sxx = 0, syy = 0;

	for (let i = 0; i < 12; i++)
	{
		const x = cs[(i + r) % 12] - mx, y = prof[i] - mp;

		sxy += x * y;
		sxx += x * x;
		syy += y * y;
	}
	return sxy / Math.sqrt(sxx * syy + 1e-12);
}

/* the best of the 24 keys for the slow chroma; the top 3 are kept */
function engine_best_key(e: t_engine): t_key_now
{
	const all: t_key_now[] = [];

	for (let r = 0; r < 12; r++)
	{
		const maj = engine_key_corr(e.chromaSlow, KS_MAJ, r);
		const min = engine_key_corr(e.chromaSlow, KS_MIN, r);

		all.push([`${NOTES[r]} major`, maj, r, false]);
		all.push([`${NOTES[r]} minor`, min, r, true]);
	}
	all.sort((a, b) => b[1] - a[1]);
	e.keyTop = all.slice(0, 3).map(([k, s]) => [k, s]);
	return all[0];
}

/* progression and mode, both read against the current key */
function engine_theory(e: t_engine): void
{
	/* 1. needs a sure key */
	const [key, ks, root, minor] = e.keyNow, now = e.n / RATE;

	if (!key || ks < 0.5)
		return;
	/* 2. the chord history as degrees of the relative-major tonic: minor-key
	 * songs match the same patterns */
	const rel = minor ? (root + 3) % 12 : root;
	const toks = e.progHist.map((c): t_token =>
	{
		const cls = c.q === "sus4" || c.q === "sus2"
			? "s" : theory_triad_class(c.q);

		return [(((c.root - rel) % 12) + 12) % 12, cls];
	});
	let p = theory_match_progression(toks);

	/* most songs loop chords nobody named: show the loop itself (two full
	 * turns of a 2-4 chord cycle) */
	if (!p)
	{
		const per = theory_find_loop(toks);

		if (per)
			p = {
				name: "loop", jp: "", pat: "", loop: true, unnamed: true,
				span: per,
			};
	}
	/* 3. the progression stays for 10 s after it was last matched */
	if (p)
	{
		const m = p.span ?? p.pat.split(" ").length;
		const romans = e.progHist.slice(-m)
			.map((c) => theory_roman_of(root, minor, c.root, c.q).roman)
			.join("–");

		e.progNow = { ...p, romans, at: now };
	}
	else if (e.progNow && now - e.progNow.at > 10)
		e.progNow = null;
	/* 4. the mode, once the track has enough notes */
	let tot = 0;

	for (const x of e.chromaTrack)
		tot += x;
	if (tot > 20)
		e.modeNow = theory_mode_of(e.chromaTrack, root, minor);
}

/* every 0.5 s of audio */
function engine_slow(e: t_engine): void
{
	engine_update_tempo(e);
	engine_update_beat(e);
	engine_rhythm_extras(e);
	if (e.heard)
		e.keyNow = engine_best_key(e);
	engine_theory(e);
}

/* one hop of the onset function done: every 0.5 s run the slow readings */
export function engine_slow_tick(e: t_engine): void
{
	e.slowAcc += HOP;
	if (e.slowAcc >= RATE / 2)
	{
		e.slowAcc -= RATE / 2;
		engine_slow(e);
	}
}
