// What the engine publishes: the stats snapshot, the tempo view, the columns,
// the onset stream and the lane points to take, the radar and long-term
// spectrum.
import { HOP, NB, NOTES, ORATE, PRIOR, RATE, ROWS }
	from "../../shared/index.ts";
import type
{
	t_cols, t_lane, t_quality, t_radar, t_stats, t_tempo_view,
} from "../../shared/index.ts";
import { lib_db, lib_mean, lib_pdb } from "../../lib/index.ts";
import { fft_row_freq } from "../fft/index.ts";
import { theory_camelot, theory_note_of, theory_roman_of }
	from "../theory/index.ts";
import { engine_bass_shown, engine_tune } from "./engine_harmony.ts";
import { engine_neck_view } from "./engine_necklace.ts";
import { engine_bpm_exact, ONSET_BACK } from "./engine_state.ts";
import type { t_engine } from "./engine_state.ts";

/* the part of the stats that comes from the theory of the chord and key */
type t_theory_view = Pick<t_stats,
	"roman" | "func" | "kind" | "timeline" | "prog" | "mode" | "prof" | "neck">;

/* Hop index of the first column taken, then clear the buffer. */
export function engine_take_cols(e: t_engine): t_cols | null
{
	if (!e.colN)
		return null;
	const len = e.colN * ROWS;
	const out = {
		n: e.colN,
		first_hop: e.colFirstHop,
		db: e.colDb.slice(0, len),
		dx: e.colDx.slice(0, len),
		dy: e.colDy.slice(0, len),
	};

	e.colN = 0;
	return out;
}

/* the onset function values since the last call */
export function engine_take_odf(e: t_engine): Float32Array | null
{
	if (!e.odfOut.length)
		return null;
	const v = Float32Array.from(e.odfOut);

	e.odfOut = [];
	return v;
}

/* the 100 ms lane points since the last call */
export function engine_take_lanes(e: t_engine): t_lane[]
{
	const l = e.lanes;

	e.lanes = [];
	return l;
}

/* copies of the three radar arrays */
export function engine_radar(e: t_engine): t_radar
{
	return {
		x: e.radarX.slice(),
		y: e.radarY.slice(),
		lev: e.radarLev.slice(),
	};
}

/* long-term spectrum in dB per row */
export function engine_long_term_db(e: t_engine): Float32Array
{
	return Float32Array.from(e.lt, (p) => 10 * Math.log10(p + 1e-20));
}

export function engine_hops(e: t_engine): number
{
	return e.hops;
}

/* true after 1 s of digital silence: the hop gate that skips the FFTs */
export function engine_is_silent(e: t_engine): boolean
{
	return e.silentHops > ORATE;
}

/* the tempo votes (prior-weighted, scaled to 1) and the beat clock */
export function engine_tempo_view(e: t_engine): t_tempo_view
{
	/* 1. votes times the prior, scaled to the largest */
	const v = new Float32Array(NB);
	let mx = 1e-9;

	for (let i = 0; i < NB; i++)
		mx = Math.max(mx, e.votes[i] * PRIOR[i]);
	for (let i = 0; i < NB; i++)
		v[i] = (e.votes[i] * PRIOR[i]) / mx;
	/* 2. the period, and the time since the last aligned beat (the beat grid
	 * frame ends with its hop and is about a sound ONSET_BACK hops earlier;
	 * audio time now = n / RATE) */
	const bpm = engine_bpm_exact(e);
	const period = Number.isFinite(bpm) ? 60 / bpm : NaN;
	let since = NaN;

	if (Number.isFinite(e.beatFrame))
	{
		since = e.n / RATE
			- ((e.beatFrame + 1 - ONSET_BACK) * HOP) / RATE;
		if (since >= period)
			since -= period;
	}
	return {
		votes: v,
		locked: Math.round(bpm),
		raw: e.bpmRaw,
		conf: e.bpmRawConf,
		challenger: e.challenger,
		challengeN: e.challengeN,
		period,
		sinceBeat: since,
	};
}

type t_peaks =
{
	tp4: number;
	spk4: number;
	tp30: number;
	spk30: number;
	sq30: number;
};

/* the largest peaks of the last 400 ms and 3 s, and the 3 s mean square of
 * the louder channel */
function engine_peaks(e: t_engine): t_peaks
{
	/* 1. walk back over the 30 blocks, newest first */
	let tp4 = 0, spk4 = 0, tp30 = 0, spk30 = 0, sq_l = 0, sq_r = 0;

	for (let k = 0; k < 30; k++)
	{
		const i = (((e.blocks - 1 - k) % 30) + 30) % 30;

		if (k < 4)
		{
			tp4 = Math.max(tp4, e.tpBlocks[i]);
			spk4 = Math.max(spk4, e.spkBlocks[i]);
		}
		tp30 = Math.max(tp30, e.tpBlocks[i]);
		spk30 = Math.max(spk30, e.spkBlocks[i]);
		sq_l += e.sqBlocksL[i];
		sq_r += e.sqBlocksR[i];
	}
	/* 2. the mean square is the louder channel's */
	return { tp4, spk4, tp30, spk30, sq30: Math.max(sq_l, sq_r) };
}

/* a row is a fixed part of an octave, so pink noise (equal power per octave)
 * fits a flat line; its density falls by 10 log10(2) dB per octave */
const PINK_TILT = 10 * Math.log10(2);

/* slope: least squares of long-term row level vs octave, 100 Hz-10 kHz (rows
 * are pink-flat; -3 = per-Hz pink) */
function engine_slope(e: t_engine): number
{
	/* 1. sums for the least-squares line */
	let sx = 0, sy = 0, sxx = 0, sxy = 0, ns = 0;

	for (let r = 0; r < ROWS; r++)
	{
		const f = fft_row_freq(r);

		if (f < 100 || f > 10000)
			continue;
		const x = Math.log2(f / 1000), y = lib_pdb(e.lt[r]);

		sx += x;
		sy += y;
		sxx += x * x;
		sxy += x * y;
		ns++;
	}
	/* 2. the line's slope, minus the pink tilt */
	if (!e.ltInit)
		return NaN;
	return (ns * sxy - sx * sy) / (ns * sxx - sx * sx) - PINK_TILT;
}

/* cutoff: highest row whose long-term level is within 35 dB of the 1-8 kHz
 * average; steep = brick wall */
function engine_cutoff(e: t_engine): { cutoff: number; steep: boolean }
{
	/* 1. the reference: mean level from 1 to 8 kHz */
	let cutoff = NaN, steep = false;

	if (!e.ltInit)
		return { cutoff, steep };
	let ref = 0, nr = 0;
	const L = Array.from(e.lt, (p) => lib_pdb(p));

	for (let r = 0; r < ROWS; r++)
	{
		const f = fft_row_freq(r);

		if (f >= 1000 && f <= 8000)
		{
			ref += L[r];
			nr++;
		}
	}
	ref /= nr;
	/* 2. the highest row with 3 rows in a row above ref - 35 dB */
	for (let r = ROWS - 3; r > 2; r--)
	{
		if (L[r] > ref - 35 && L[r - 1] > ref - 35 && L[r - 2] > ref - 35)
		{
			cutoff = fft_row_freq(r);
			steep = r < ROWS - 7 && L[r - 6] - L[r + 6] > 25;
			break;
		}
	}
	return { cutoff, steep };
}

/* spread of the raw tempo over the last few updates */
function engine_stability(e: t_engine): number
{
	if (e.rawHist.length < 4)
		return NaN;
	const m = lib_mean(e.rawHist);

	return Math.sqrt(lib_mean(e.rawHist.map((v) => (v - m) ** 2)));
}

/* the roman numeral, timeline, progression, mode, profile and necklace */
function engine_theory_view(
	e: t_engine, root: number, q: t_quality, score: number): t_theory_view
{
	/* 1. the key must be sure enough to name a function */
	const [key, ks, kr, minor] = e.keyNow, now = e.n / RATE;
	const key_ok = !!key && ks > 0.5;
	const r = key_ok && score > 0.6
		? theory_roman_of(kr, minor, root, q)
		: { roman: "", func: "", kind: "" };
	/* 2. the last 8 chords with their durations */
	const h = e.progHist.slice(-8);
	const timeline = key_ok ? h.map((c, i) => ({
		name: c.name,
		...theory_roman_of(kr, minor, c.root, c.q),
		dur: (i + 1 < h.length ? h[i + 1].t : now) - c.t,
	})) : [];
	/* 3. progression, profile of the whole track */
	let tot = 0;

	for (const x of e.chromaTrack)
		tot += x;
	const pn = e.progNow;
	const prog = pn ? {
		name: pn.name,
		jp: pn.jp,
		pat: pn.pat,
		loop: pn.loop,
		approx: !!pn.approx,
		unnamed: !!pn.unnamed,
		romans: pn.romans,
	} : null;

	return {
		...r,
		timeline,
		prog,
		mode: key_ok ? e.modeNow : null,
		prof: Array.from(e.chromaTrack, (x) => (tot ? x / tot : 0)),
		neck: engine_neck_view(e),
	};
}

/* everything the page shows about the track so far */
export function engine_snapshot(e: t_engine): t_stats
{
	/* 1. loudness, peaks, hits */
	const [LRA, lraLo, lraHi] = e.lraCache;
	const pk = engine_peaks(e);
	let hits = 0;

	for (let i = 0; i < 10; i++)
		hits += e.hitBlocks[i];
	/* 2. stereo, long-term spectrum */
	const side = e.totS / (e.totM + e.totS + 1e-20);
	const mono_loss = lib_pdb((e.totL + e.totR) / 2) - lib_pdb(e.totM);
	const lr = lib_pdb(e.totR) - lib_pdb(e.totL);
	const slope = engine_slope(e);
	const { cutoff, steep } = engine_cutoff(e);
	/* 3. chord, key, tuning, bass */
	const { name: chord, score: chordScore, tones: chordTones,
		root: chordRoot, q: chordQ } = e.chordNow;
	const [key, keyScore, keyRoot, keyMinor] = e.keyNow;
	const tune = engine_tune(e);
	const bass_hz = engine_bass_shown(e), bass_ok = Number.isFinite(bass_hz);
	const I = e.I, TPmax = lib_db(e.tpMax), S = e.S;

	/* 4. all of it, in the order the page and the play log know */
	return {
		t: e.n / RATE, heard: e.heard, level: e.level, gain: e.gainDb,
		M: e.M, S, I, LRA, lraLo, lraHi, Mmax: e.Mmax, Smax: e.Smax,
		TP: lib_db(pk.tp4), TPmax, SPK: lib_db(pk.spk4),
		SPKmax: lib_db(e.spkMax),
		PLR: TPmax - I, PSR: lib_db(pk.tp30) - S, DR: e.drCache,
		crest: lib_db(pk.spk30) - lib_pdb(pk.sq30 / 30),
		overs: e.overs, clips: e.clips, hits,
		side, corr: e.corr, monoLoss: mono_loss, lr, lowSide: e.lowSide,
		widthBands: Array.from(e.widthB),
		centroid: e.centroid, rolloff: e.rolloff, flatness: e.flatness,
		slope, cutoff, steep, bal: [...e.balDev],
		bpm: Math.round(engine_bpm_exact(e)), bpmRaw: e.bpmRaw,
		bpmConf: e.bpmRawConf,
		challenger: e.challenger, challengeN: e.challengeN,
		stability: engine_stability(e), swing: e.swing, meter: e.meter,
		onsetRate: e.onsetTimes.length / 4, onsetPeak: e.onsetPeak,
		chroma: Array.from(e.chromaFast), chord, chordScore, chordTones,
		chords: [...e.chords],
		key, keyScore, keyRoot, keyMinor,
		camelot: key ? theory_camelot(keyRoot, keyMinor) : "",
		relKey: engine_rel_key(key, keyRoot, keyMinor),
		keyTop: e.keyTop.map(([k, s]) => [k, s] as [string, number]),
		tune, a4: 440 * 2 ** (tune / 1200),
		bass: bass_ok ? theory_note_of(bass_hz)[0] : "", bassHz: bass_hz,
		chordRoot, chordQ,
		...engine_theory_view(e, chordRoot, chordQ, chordScore),
	};
}

/* the relative key: a minor key's major, a major key's minor */
function engine_rel_key(key: string, root: number, minor: boolean): string
{
	if (!key)
		return "";
	if (minor)
		return `${NOTES[(root + 3) % 12]} major`;
	return `${NOTES[(root + 9) % 12]} minor`;
}
