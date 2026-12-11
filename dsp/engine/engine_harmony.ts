// Chroma, tuning, bass note, chord steps, key, progression and mode; and the
// 0.5 s tick that runs the slow readings.
import { HOP, NOTES, RATE } from "../../shared/index.ts";
import type { t_chord_hit } from "../../shared/index.ts";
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
	engine_rhythm_extras, engine_update_tempo,
} from "./engine_rhythm.ts";
import { engine_update_beat } from "./engine_beat.ts";
import { DOWN_TUNE, engine_down_add } from "./engine_downbeat.ts";
import
{
	TONAL_TUNE, engine_has_notes, engine_tonal_judge, engine_tonal_step,
} from "./engine_tonal.ts";
import { ONSET_BACK } from "./engine_state.ts";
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
	const at = lib_ease(dt, TONAL_TUNE.grid_tau_s);

	e.tuneRe += (re / wsum - e.tuneRe) * at;
	e.tuneIm += (im / wsum - e.tuneIm) * at;
	e.tuneN++;
	const t = engine_tune(e);

	if (Math.abs(t - e.pcTune) > 4)
		engine_retune(e, t);
}

/* Tunables of the bass note (FLOW-4). The note is the one of MIDI lo..hi
 * (31 to 123 Hz; a higher bass reads as the note an octave down, the same
 * name) whose harmonics together are strongest: `weights[h]` times the
 * amplitude at (h + 1) times its frequency. A 5.9 Hz bin cannot tell two low
 * notes apart by their fundamentals (a semitone is 2.4 Hz at 41 Hz) and the
 * kick drum sits on them; the harmonics are clear of both, so the second
 * weighs most. Measured against the isolated bass stems of 39 charted songs
 * (docs/TRUTH-SET.md, `npm run truth:bass`), frames with the right note
 * name: the strongest peak of 30-250 Hz alone 75.8 % (11.4 % a fifth up: the
 * third harmonic, or the guitars' fifth); 5 harmonics from 1 down to 0.4
 * over 31-247 Hz about 85 %; these 89.0 % (2.3 % a fifth up). */
export const BASS_TUNE =
{
	lo: 23,
	hi: 47,
	weights: [0.6, 1, 0.8, 0.6, 0.4, 0.3, 0.25, 0.2],
	/* the note counts when its first `low` harmonics (all under 250 Hz)
	 * hold this share of the power: a tone at 1 kHz is the eighth harmonic
	 * of a low B, one at 330 Hz the third of a low A, and neither is a
	 * bass */
	low: 2,
	share: 0.02,
	/* For the bar's beat 1 a note is held through this many frames (43 ms
	 * each) without it, and no longer: a loud hit takes the power for a
	 * frame or two, but the gap between a kick and a snare is not a note.
	 * Held without limit, drums alone read as a bass that changes note on
	 * every hit, and beat 1 went to the snare's beat on 21 % of the views
	 * of 23 drum recordings (docs/TRUTH-SET.md). Beat 1 there with 0, 1,
	 * 2, 3 and 5 frames: 43, 45, 48, 45 and 42 % (39 % without limit); the
	 * same recordings with their band 59, 61, 60, 60 and 62 % (64 %); the
	 * 52 songs 73, 74, 74, 73 and 73 % (73 %) */
	bridge: 2,
	/* the note is shown for this long after the last frame that held it */
	show_s: 1,
} as const;

/* the bass note to show, Hz: the last one heard, NaN once none has been
 * held for BASS_TUNE.show_s */
export function engine_bass_shown(e: t_engine): number
{
	const gap_s = (e.bassGap * 4 * HOP) / RATE;

	return gap_s <= BASS_TUNE.show_s ? e.bassHz : NaN;
}

/* the amplitude of the 8192 power spectrum `p` at `hz`, between its bins */
function engine_amp_at(p: Float64Array, hz: number): number
{
	const k = hz / (RATE / 8192), k0 = Math.floor(k), u = k - k0;

	return Math.sqrt(p[k0]) * (1 - u) + Math.sqrt(p[k0 + 1]) * u;
}

/* bass note: the low note whose harmonics are strongest, if it stands out;
 * its name comes from the harmonics together, its frequency from the
 * strongest of them */
function engine_pitch_bass(e: t_engine, p: Float64Array): void
{
	/* 1. the best note, on the track's tuning */
	const tune = e.pcTune / 100, w = BASS_TUNE.weights;
	let best_hz = NaN, best = 0, best_pow = 0, best_h = 1;

	for (let m = BASS_TUNE.lo; m <= BASS_TUNE.hi; m++)
	{
		const hz = 440 * 2 ** ((m - 69 + tune) / 12);
		let s = 0, pow = 0, top = 0, top_h = 1;

		for (let h = 0; h < w.length; h++)
		{
			const a = engine_amp_at(p, hz * (h + 1));

			s += w[h] * a;
			if (h < BASS_TUNE.low)
				pow += a * a;
			if (a > top)
			{
				top = a;
				top_h = h + 1;
			}
		}
		if (s > best)
		{
			best = s;
			best_hz = hz;
			best_pow = pow;
			best_h = top_h;
		}
	}
	/* 2. it counts when its low harmonics hold a share of the total power;
	 * else the last note stays shown, and the gap since it grows */
	let tot = 0;

	for (let k = 1; k <= 4096; k++)
		tot += p[k];
	const counts = best_pow > tot * BASS_TUNE.share;

	e.bassGap = counts ? 0 : e.bassGap + 1;
	if (!counts)
		return;
	/* 3. its frequency: where its strongest harmonic peaks, when that is
	 * within half a semitone of the note */
	const df = RATE / 8192, k0 = Math.round((best_hz * best_h) / df);
	let kb = k0;

	for (let k = k0 - 1; k <= k0 + 1; k++)
	{
		if (p[k] > p[kb])
			kb = k;
	}
	const peaks = p[kb] >= p[kb - 1] && p[kb] >= p[kb + 1];
	const hz = ((kb + engine_peak_offset(p, kb)) * df) / best_h;

	e.bassHz = peaks && Math.abs(hz / best_hz - 1) < 0.03 ? hz : best_hz;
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
	/* 2. fast chroma (chords), slow chroma (key), whole-track profile; the
	 * key and the profile do not listen to noise */
	const af = lib_ease(dt, 0.4), as = lib_ease(dt, 10);

	engine_tonal_step(e, p);
	const notes = engine_has_notes(e) ? 1 : 0;

	e.tonalShare += (notes - e.tonalShare) * lib_ease(dt, TONAL_TUNE.share_s);

	for (let i = 0; i < 12; i++)
	{
		e.chromaFast[i] += (ct[i] / mx - e.chromaFast[i]) * af;
		e.chromaSlow[i] += (ct[i] / mx - e.chromaSlow[i]) * as * notes;
		e.chromaTrack[i] += (ct[i] / mx) * notes;
	}
	/* 3. tuning and bass */
	engine_pitch_tuning(e, p, dt);
	engine_tonal_judge(e);
	engine_pitch_bass(e, p);
	e.bassShare += ((e.bassGap === 0 ? 1 : 0) - e.bassShare)
		* lib_ease(dt, TONAL_TUNE.bass_s);
	/* 4. how much the harmony just changed, for the bar's beat 1 */
	engine_pitch_change(e, ct);
}

/* Frames (hops) from the newest onset frame back to the boundary between
 * the `span` newest chroma frames and the `span` before them. The k-th newest
 * 8192 window is centred 8 + 4k hops back; an onset frame is about a moment
 * ONSET_BACK hops before its end. */
function engine_change_back(span: number): number
{
	return 8 + 4 * span - 2 - ONSET_BACK;
}

/* the chord change: 1 - cosine of the mean of the `span` chroma frames before
 * a moment and the `span` after it */
function engine_chord_change(e: t_engine, n: number, span: number): number
{
	/* 1. the older and the newer frames */
	const ring = e.chromaRing, len = ring.length / 12;
	const before = new Float64Array(12), after = new Float64Array(12);

	for (let j = 0; j < 2 * span; j++)
	{
		const row = ((n - j) % len) * 12, to = j < span ? after : before;

		for (let i = 0; i < 12; i++)
			to[i] += ring[row + i];
	}
	/* 2. their distance */
	let ab = 0, aa = 0, bb = 0;

	for (let i = 0; i < 12; i++)
	{
		ab += before[i] * after[i];
		aa += before[i] * before[i];
		bb += after[i] * after[i];
	}
	return aa > 0 && bb > 0 ? 1 - ab / Math.sqrt(aa * bb) : 0;
}

/* the bass note (0 = C) held most among the `span` chroma frames that end
 * `from` frames before frame `n`, and the share of them that hold it */
function engine_bass_held(
	e: t_engine, n: number, from: number, span: number): [number, number]
{
	/* 1. count each note over the frames */
	const count = new Array<number>(12).fill(0), len = e.bassRing.length;
	let best = -1;

	if (n < from + span - 1)
		return [-1, 0];
	for (let j = from; j < from + span; j++)
	{
		const pc = e.bassRing[(n - j) % len];

		if (pc < 0)
			continue;
		count[pc]++;
		if (best < 0 || count[pc] > count[best])
			best = pc;
	}
	/* 2. the most counted, and its share */
	return [best, best < 0 ? 0 : count[best] / span];
}

/* The two changes of harmony that tell the necklace where beat 1 is: the
 * chord change over DOWN_TUNE.span chroma frames each side, and the bass
 * note change over bass_span each side (how surely both notes are held). */
function engine_pitch_change(e: t_engine, ct: Float64Array): void
{
	/* 1. this frame into the two rings */
	const n = e.chromaRingN++, hs = DOWN_TUNE.span;
	const bs = DOWN_TUNE.bass_span, at = e.oCount - 1;
	const pc = Math.round(12 * Math.log2(e.bassHz / 440)) + 9;

	e.chromaRing.set(ct, (n % (e.chromaRing.length / 12)) * 12);
	e.bassRing[n % e.bassRing.length] =
		e.bassGap <= BASS_TUNE.bridge && e.bassHz > 0
			? ((pc % 12) + 12) % 12 : -1;
	/* 2. the chord change */
	if (n >= 2 * hs - 1)
		engine_down_add(e, 0, engine_chord_change(e, n, hs),
			at - engine_change_back(hs));
	/* 3. the bass change */
	if (n >= 2 * bs - 1)
	{
		const [now, now_share] = engine_bass_held(e, n, 0, bs);
		const [was, was_share] = engine_bass_held(e, n, bs, bs);
		const moved = now >= 0 && was >= 0 && now !== was;

		engine_down_add(e, 1, moved ? now_share * was_share : 0,
			at - engine_change_back(bs));
	}
}

/* what is named where there are no notes */
const NO_CHORD: t_chord_hit =
	{ name: "", score: 0, tones: [], root: 0, q: "maj" };

/* every 8th hop: the best chord of the fast chroma (none in noise); a chord
 * held for about 0.5 s joins the history */
export function engine_chord_step(e: t_engine): void
{
	/* 1. the chord, read against the key once it is sure enough */
	const [k, ks, kr, km] = e.keyNow;
	const key = k && ks >= 0.5 ? [kr, km] as [number, boolean] : undefined;
	const [bass, share] = engine_bass_held(e, e.chromaRingN - 1, 0, 8);
	const held = share >= 0.5 ? bass : undefined;
	const c = engine_has_notes(e)
		? theory_best_chord(e.chromaFast, key, held) : NO_CHORD;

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

/* the best of the 24 keys for the slow chroma; the top 3 are kept. No key
 * while the slow chroma is empty (nothing but noise was heard). */
function engine_best_key(e: t_engine): t_key_now
{
	const all: t_key_now[] = [];

	/* 1. nothing to read, or hardly a note in the last seconds */
	if (!e.chromaSlow.some((v) => v > 0)
		|| e.tonalShare < TONAL_TUNE.key_share)
	{
		e.keyTop = [];
		return ["", 0, 0, false];
	}
	/* 2. every key's correlation, the best first */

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
		const cls = c.q === "sus4" || c.q === "sus2" || c.q === "5"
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
