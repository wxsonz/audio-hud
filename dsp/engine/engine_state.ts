// The state of one analysis engine and the three things that touch all of it:
// create, set gain, reset.
import {
	BAL, NB, OLEN, RADAR_BANDS, RATE, ROWS, WIDTH_BANDS,
} from "../../shared/index.ts";
import type
{
	t_chord_hit, t_lane, t_mode, t_neck, t_prog, t_quality,
} from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";
import
{
	fft_create, fft_row_freq, fft_row_map_create, fft_rows_in,
} from "../fft/index.ts";
import type { t_fft, t_ring, t_row_map } from "../fft/index.ts";
import { engine_retune } from "./engine_harmony.ts";
import { NECK_BINS, engine_neck_clear } from "./engine_necklace.ts";
import { engine_tonal_span } from "./engine_tonal.ts";

/* FFT sizes of the three tiers: lows, mids, highs */
export const TIER_N = [8192, 2048, 512];
/* How many hops back the column reads each tier when the tiers are aligned
 * (engine_set_align). A window shows an event when its centre is on it:
 * 4096 frames after it for the longest tier, whose rows then hold for 4
 * hops, 1024 and 256 frames for the two shorter ones. An impulse is loudest
 * 104, 19 and 8 ms after it (tests/dsp/engine/reference_spectrogram): 8 and
 * 9 hops of 10.7 ms apart. Held back so, the three are within half a
 * column of each other */
export const ALIGN_HOPS = [0, 8, 9];
export const RING = 1 << 15;
/* the place of `x` on a ring of `n`: x modulo n, never negative */
export function engine_mod(x: number, n: number): number
{
	return ((x % n) + n) % n;
}

/* An onset frame is the flux of a 2048-point window that ends with its hop:
 * the sound it is about is at the window's centre, this many frames (hops)
 * before that end. Measured on the 52 charted songs of docs/TRUTH-SET.md:
 * without it the beat reads a median 18.3 ms late (2 hops are 21.3 ms). */
export const ONSET_BACK = 2;
/* frames in one block of the DR meter: 3 s */
export const DR_BLOCK = RATE * 3;
/* I, LRA and DR are measured over at most the last hour (FLOW-3): a longer
 * stream (a mix, a radio) drops its oldest values. 100 ms values of M and
 * S, 3 s blocks of DR */
export const LOUD_WINDOW_S = 3600;
export const LOUD_VALUES_MAX = LOUD_WINDOW_S * 10;
export const DR_BLOCKS_MAX = LOUD_WINDOW_S / 3;

export type t_engine_opts = { spectral?: boolean };

export type t_prog_now = t_prog & { romans: string; at: number };

export type t_prog_hit =
	{ name: string; root: number; q: t_quality; t: number };

export type t_key_now = [string, number, number, boolean];

/* what the last 100 ms update of the necklace named; the view adds where in
 * the bar we are now. rot is the step that is the downbeat */
export type t_neck_shown =
	Omit<t_neck, "sinceBar" | "barS"> & { rot: number };

/* one answer of the necklace's namer and its fading vote */
export type t_neck_vote = { groove: string; down: number; v: number };

/* the time constants (s) engine_set_smooth takes; 0 is no average */
export type t_engine_smooth = { lt_s: number; bal_s: number; feat_s: number };

/* the smoothing of an engine nobody set: the analysis the goldens pin (the
 * page always sends its own setting, TONE_SMOOTH, at start) */
export const SMOOTH_DEFAULT: t_engine_smooth =
	{ lt_s: 4, bal_s: 1.5, feat_s: 0.3 };

export type t_engine =
{
	spectral: boolean;
	gainLin: number;
	gainDb: number;
	ring: t_ring;
	/* frames processed (audio clock) */
	n: number;
	/* per-sample state */
	kst: Float64Array;
	tpHL: Float64Array;
	tpHR: Float64Array;
	tpI: number;
	blkSum: number;
	blkN: number;
	blkTp: number;
	blkSpk: number;
	blkHits: number;
	cLR: number;
	cLL: number;
	cRR: number;
	drSL: number;
	drSR: number;
	drPL: number;
	drPR: number;
	drN: number;
	hitThresh: number;
	/* loudness: 100 ms K-weighted energies, last 30 */
	sub: number[];
	gated: number[];
	shortTerm: number[];
	tpBlocks: Float64Array;
	spkBlocks: Float64Array;
	/* each channel's mean square per block: the crest is the peak over
	 * the RMS of the louder channel, not of both pooled (a silent channel
	 * halved the RMS and read 3 dB of crest that is not there) */
	sqBlocksL: Float64Array;
	sqBlocksR: Float64Array;
	hitBlocks: Float64Array;
	blocks: number;
	M: number;
	S: number;
	I: number;
	Mmax: number;
	Smax: number;
	tpMax: number;
	spkMax: number;
	overs: number;
	clips: number;
	corr: number;
	drRmsL: number[];
	drRmsR: number[];
	drPkL: number[];
	drPkR: number[];
	lraCache: [number, number, number];
	drCache: number;
	lanes: t_lane[];
	/* spectra */
	ffts: t_fft[];
	maps: t_row_map[];
	tierW: Float64Array;
	rLo: number[];
	rHi: number[];
	/* per tier: row L, R, M, S */
	tr: Float64Array[];
	/* the column reads each tier as it was ALIGN_HOPS ago */
	align: boolean;
	/* per tier: its rows of the last ALIGN_HOPS + 1 hops, and the oldest */
	trPast: Float64Array[][];
	trOld: Float64Array[];
	/* rowL, rowR, rowM, rowS; and the same of the aligned tiers */
	rows: Float64Array[];
	shown: Float64Array[];
	rowL: Float64Array;
	rowR: Float64Array;
	rowM: Float64Array;
	rowS: Float64Array;
	lastCol: Float32Array;
	colCap: number;
	colN: number;
	/* hop index of the first column in the buffer */
	colFirstHop: number;
	colDb: Float32Array;
	colDx: Int8Array;
	colDy: Int8Array;
	hops: number;
	sinceHop: number;
	slowAcc: number;
	got8192: boolean;
	silentHops: number;
	/* radar */
	bandOf: Uint8Array;
	bandRows: Float64Array;
	bL: Float64Array;
	bR: Float64Array;
	bM: Float64Array;
	bS: Float64Array;
	radarX: Float32Array;
	radarY: Float32Array;
	radarLev: Float32Array;
	/* features */
	heard: boolean;
	level: number;
	centroid: number;
	flatness: number;
	rolloff: number;
	totL: number;
	totR: number;
	totM: number;
	totS: number;
	lowSide: number;
	widthB: Float64Array;
	/* smoothed mid and side power of each width band: widthB is their ratio */
	widthM: Float64Array;
	widthS: Float64Array;
	/* the 2048 power spectrum, smoothed by featTau: centroid, flatness and
	 * rolloff are read from it */
	featP: Float64Array;
	balP: Float64Array;
	balDev: number[];
	balRows: number[][];
	widthRows: number[][];
	/* long-term row power (linear EMA) */
	lt: Float64Array;
	ltInit: boolean;
	/* hops the long-term spectrum has seen since it started */
	ltN: number;
	/* time constants (s) of the long-term spectrum, the balance bands and
	 * centroid / rolloff / flatness: a setting, kept through a reset; 0 is
	 * no average */
	ltTau: number;
	balTau: number;
	featTau: number;
	laneLo: number;
	laneMid: number;
	laneHi: number;
	laneN: number;
	/* pitch */
	pcOfBin: Int8Array;
	pcTune: number;
	chromaFast: Float64Array;
	chromaSlow: Float64Array;
	chromaTmp: Float64Array;
	/* notes or noise (engine_tonal.ts): the block of summed spectra, the
	 * spectra in it, the smoothed flatness (NaN before the first block) */
	tonalSum: Float64Array;
	tonalN: number;
	tonalFlat: number;
	/* blocks in a row that read as noise */
	tonalRun: number;
	/* the grid of the peaks has been read once (engine_tonal.ts) */
	tonalJudged: boolean;
	/* the share of the last seconds that held notes, 0 to 1 */
	tonalShare: number;
	tuneRe: number;
	tuneIm: number;
	tuneN: number;
	bassHz: number;
	/* 8192 windows since one held a bass note (0: bassHz is this one's) */
	bassGap: number;
	/* the share of the last seconds whose window held a bass note */
	bassShare: number;
	chordCand: string;
	chordCandN: number;
	chordNow: t_chord_hit;
	chords: string[];
	progHist: t_prog_hit[];
	progNow: t_prog_now | null;
	chromaTrack: Float64Array;
	modeNow: t_mode | null;
	neck: Float64Array[];
	neckP: number;
	neckSteps: number;
	neckAnchor: number;
	neckOff: number;
	neckSeenBeat: number;
	neckRotRem: number;
	/* the shown downbeat, in bins of the ring (moves with the ring), NaN
	 * before the first answer; the shown groove and layer names */
	neckDown: number;
	neckGroove: string;
	neckNames: string[];
	/* the namer's recent answers (groove, downbeat in ring bins) with their
	 * fading votes */
	neckVotes: t_neck_vote[];
	neckShown: t_neck_shown | null;
	neckPrev: Float64Array;
	neckPrevOk: boolean;
	neckHist: number[][];
	/* how much the harmony changes at each place of the bar, folded onto the
	 * ring's bins like the drum onsets: [the chord change, the bass change] */
	neckHarm: Float64Array[];
	/* how many changes each of the two holds, faded like them: the ring's
	 * sum over this is the mean change */
	neckHarmN: [number, number];
	/* the last 32 chroma frames (12 values each), the bass note's pitch class
	 * at the last 16 (-1: none) and how many frames were written */
	chromaRing: Float64Array;
	bassRing: Int8Array;
	chromaRingN: number;
	keyNow: t_key_now;
	keyTop: [string, number][];
	/* onsets and tempo */
	prevLog: Float64Array;
	prevLogOk: boolean;
	onset: Float64Array;
	/* the kick band's flux of the same frames (the necklace's first band) */
	onsetLow: Float64Array;
	/* The beat's long memory: squared onset values folded onto one beat
	 * (BEAT_TUNE.bins bins from beatAnchor, a frame index on a beat), the
	 * fractional period they were folded at, and the locked tempo the fold
	 * belongs to */
	beatFold: Float64Array;
	beatAnchor: number;
	beatP: number;
	beatFoldBpm: number;
	oCount: number;
	odfOut: number[];
	votes: Float64Array;
	bpmRaw: number;
	bpmRawConf: number;
	bpmLocked: number;
	/* the exact tempo near the lock (the median of fineHist, the last comb
	 * readings), NaN before the first; fineLock: the lock they belong to */
	bpmFine: number;
	fineHist: number[];
	fineLock: number;
	challenger: number;
	challengeN: number;
	silentFor: number;
	rawHist: number[];
	/* onset-function frame index of the last aligned beat */
	beatFrame: number;
	pickedTo: number;
	onsetTimes: number[];
	onsetPeak: number;
	swing: number;
	meter: number;
	/* updates in a row that guessed the other meter */
	meterCandN: number;
};

/* the engine before the tables of its rows are filled */
/* n arrays of len zeros */
function engine_blank_rows(n: number, len: number): Float64Array[]
{
	return Array.from({ length: n }, () => new Float64Array(len));
}

function engine_blank(spectral: boolean): t_engine
{
	/* 1. every field at its start value */
	const ring = { l: new Float32Array(RING), r: new Float32Array(RING) };

	return {
		spectral,
		gainLin: 1,
		gainDb: 0,
		ring,
		n: 0,
		kst: new Float64Array(16),
		tpHL: new Float64Array(16),
		tpHR: new Float64Array(16),
		tpI: 0,
		blkSum: 0,
		blkN: 0,
		blkTp: 0,
		blkSpk: 0,
		blkHits: 0,
		cLR: 0,
		cLL: 0,
		cRR: 0,
		drSL: 0,
		drSR: 0,
		drPL: 0,
		drPR: 0,
		drN: 0,
		hitThresh: Infinity,
		sub: [],
		gated: [],
		shortTerm: [],
		tpBlocks: new Float64Array(30),
		spkBlocks: new Float64Array(30),
		sqBlocksL: new Float64Array(30),
		sqBlocksR: new Float64Array(30),
		hitBlocks: new Float64Array(10),
		blocks: 0,
		M: -Infinity,
		S: -Infinity,
		I: -Infinity,
		Mmax: -Infinity,
		Smax: -Infinity,
		tpMax: 0,
		spkMax: 0,
		overs: 0,
		clips: 0,
		corr: 0,
		drRmsL: [],
		drRmsR: [],
		drPkL: [],
		drPkR: [],
		lraCache: [NaN, NaN, NaN],
		drCache: NaN,
		lanes: [],
		ffts: TIER_N.map((n) => fft_create(n)),
		maps: TIER_N.map((n) => fft_row_map_create(n)),
		tierW: new Float64Array(3 * ROWS),
		rLo: [0, 0, 0],
		rHi: [0, 0, 0],
		tr: TIER_N.map(() => new Float64Array(4 * ROWS)),
		align: false,
		trPast: ALIGN_HOPS.map((n) => engine_blank_rows(n + 1, 4 * ROWS)),
		trOld: [],
		rows: [],
		shown: engine_blank_rows(4, ROWS),
		rowL: new Float64Array(ROWS),
		rowR: new Float64Array(ROWS),
		rowM: new Float64Array(ROWS),
		rowS: new Float64Array(ROWS),
		lastCol: new Float32Array(ROWS),
		colCap: 512,
		colN: 0,
		colFirstHop: 0,
		colDb: new Float32Array(512 * ROWS),
		colDx: new Int8Array(512 * ROWS),
		colDy: new Int8Array(512 * ROWS),
		hops: 0,
		sinceHop: 0,
		slowAcc: 0,
		got8192: false,
		silentHops: 0,
		bandOf: new Uint8Array(ROWS),
		bandRows: new Float64Array(RADAR_BANDS),
		bL: new Float64Array(RADAR_BANDS),
		bR: new Float64Array(RADAR_BANDS),
		bM: new Float64Array(RADAR_BANDS),
		bS: new Float64Array(RADAR_BANDS),
		radarX: new Float32Array(RADAR_BANDS),
		radarY: new Float32Array(RADAR_BANDS),
		radarLev: new Float32Array(RADAR_BANDS).fill(-120),
		heard: false,
		level: -120,
		centroid: 1000,
		flatness: 0,
		rolloff: 8000,
		totL: 0,
		totR: 0,
		totM: 0,
		totS: 0,
		lowSide: 0,
		widthB: new Float64Array(4),
		widthM: new Float64Array(4),
		widthS: new Float64Array(4),
		featP: new Float64Array(1025),
		balP: new Float64Array(BAL.length),
		balDev: new Array<number>(BAL.length).fill(0),
		balRows: [],
		widthRows: [],
		lt: new Float64Array(ROWS),
		ltInit: false,
		ltN: 0,
		ltTau: SMOOTH_DEFAULT.lt_s,
		balTau: SMOOTH_DEFAULT.bal_s,
		featTau: SMOOTH_DEFAULT.feat_s,
		laneLo: 0,
		laneMid: 0,
		laneHi: 0,
		laneN: 0,
		pcOfBin: new Int8Array(4097),
		pcTune: 0,
		chromaFast: new Float64Array(12),
		chromaSlow: new Float64Array(12),
		chromaTmp: new Float64Array(12),
		tonalSum: new Float64Array(engine_tonal_span()[1]),
		tonalN: 0,
		tonalFlat: NaN,
		tonalRun: 0,
		tonalJudged: false,
		tonalShare: 1,
		tuneRe: 0,
		tuneIm: 0,
		tuneN: 0,
		bassHz: NaN,
		bassGap: Infinity,
		bassShare: 1,
		chordCand: "",
		chordCandN: 0,
		chordNow: { name: "", score: 0, tones: [], root: 0, q: "maj" },
		chords: [],
		progHist: [],
		progNow: null,
		chromaTrack: new Float64Array(12),
		modeNow: null,
		neck: [],
		neckP: NaN,
		neckSteps: 16,
		neckAnchor: NaN,
		neckOff: 0,
		neckSeenBeat: NaN,
		neckRotRem: 0,
		neckDown: NaN,
		neckGroove: "",
		neckNames: ["", "", ""],
		neckVotes: [],
		neckShown: null,
		neckPrev: new Float64Array(NECK_BINS),
		neckPrevOk: false,
		neckHist: [[], [], []],
		neckHarm: [],
		neckHarmN: [0, 0],
		chromaRing: new Float64Array(32 * 12),
		bassRing: new Int8Array(16),
		chromaRingN: 0,
		keyNow: ["", 0, 0, false],
		keyTop: [],
		prevLog: new Float64Array(1025),
		prevLogOk: false,
		onset: new Float64Array(OLEN),
		onsetLow: new Float64Array(OLEN),
		beatFold: new Float64Array(24),
		beatAnchor: NaN,
		beatP: NaN,
		beatFoldBpm: NaN,
		oCount: 0,
		odfOut: [],
		votes: new Float64Array(NB),
		bpmRaw: NaN,
		bpmRawConf: 0,
		bpmLocked: NaN,
		bpmFine: NaN,
		fineHist: [],
		fineLock: NaN,
		challenger: NaN,
		challengeN: 0,
		silentFor: 0,
		rawHist: [],
		beatFrame: NaN,
		pickedTo: 0,
		onsetTimes: [],
		onsetPeak: 0,
		swing: NaN,
		meter: 4,
		meterCandN: 0,
	};
}

export function engine_create(opts: t_engine_opts): t_engine
{
	const e = engine_blank(opts.spectral ?? true);

	e.rows = [e.rowL, e.rowR, e.rowM, e.rowS];
	e.trOld = [...e.tr];

	/* 1. tier weights per row (lows below 250 Hz, highs above 3 kHz) and
	 * the radar band of each row */
	for (let r = 0; r < ROWS; r++)
	{
		const f = fft_row_freq(r);
		const w0 = lib_clamp(0.5 - 2 * Math.log2(f / 250), 0, 1);
		const w2 = lib_clamp(0.5 + 2 * Math.log2(f / 3000), 0, 1);

		e.tierW[r] = w0;
		e.tierW[ROWS + r] = 1 - w0 - w2;
		e.tierW[2 * ROWS + r] = w2;
		const band = Math.floor((r * RADAR_BANDS) / ROWS);

		e.bandOf[r] = Math.min(RADAR_BANDS - 1, band);
		e.bandRows[e.bandOf[r]]++;
	}
	/* 2. the first and last row each tier feeds */
	for (let t = 0; t < 3; t++)
	{
		let lo = ROWS, hi = -1;

		for (let r = 0; r < ROWS; r++)
		{
			if (e.tierW[t * ROWS + r] > 0)
			{
				lo = Math.min(lo, r);
				hi = Math.max(hi, r);
			}
		}
		e.rLo[t] = lo;
		e.rHi[t] = hi;
	}
	/* 3. rows of each balance and width band; tuning at 440 Hz */
	e.balRows = BAL.map(([, f0, f1]) => fft_rows_in(f0, f1));
	e.widthRows = WIDTH_BANDS.map(([, f0, f1]) => fft_rows_in(f0, f1));
	engine_retune(e, 0);
	return e;
}

/* Whether the spectrogram's column shows the three tiers at one moment: the
 * two shorter ones are held back until the longest window's centre is where
 * theirs was, so a hit is one upright stroke about 100 ms after it, not a
 * slanted one from 8 ms on. Radar, lanes and features stay as they are. */
export function engine_set_align(e: t_engine, on: boolean): void
{
	e.align = on;
}

/* how fast the long-term spectrum, the balance bands and centroid, rolloff
 * and flatness follow the music: time constants in seconds, 0 for none (the
 * caller checks them) */
export function engine_set_smooth(e: t_engine, taus: t_engine_smooth): void
{
	e.ltTau = taus.lt_s;
	e.balTau = taus.bal_s;
	e.featTau = taus.feat_s;
}

/* The volume reading lags the real change by up to a poll: peaks taken with
 * the stale gain are fake, so drop them. */
export function engine_set_gain_db(e: t_engine, d: number): void
{
	/* 1. clamp what comes in */
	const g = Number.isFinite(d) ? lib_clamp(d, -40, 40) : 0;

	/* 2. a real change: forget peaks and rescale the true-peak history, which
	 * was taken at the old gain */
	if (Math.abs(g - e.gainDb) > 0.5)
	{
		e.tpMax = 0;
		e.spkMax = 0;
		e.overs = 0;
		e.clips = 0;
		e.blkTp = 0;
		e.blkSpk = 0;
		e.tpBlocks.fill(0);
		e.spkBlocks.fill(0);
		const k = 10 ** ((g - e.gainDb) / 20);

		for (let i = 0; i < 16; i++)
		{
			e.tpHL[i] *= k;
			e.tpHR[i] *= k;
		}
	}
	/* 3. the new gain */
	e.gainDb = g;
	e.gainLin = 10 ** (e.gainDb / 20);
}

/* new track scope: everything that summarises "this track" starts over */
export function engine_reset(e: t_engine): void
{
	/* 1. loudness */
	e.gated = [];
	e.shortTerm = [];
	e.Mmax = -Infinity;
	e.Smax = -Infinity;
	e.I = -Infinity;
	e.tpMax = 0;
	e.spkMax = 0;
	e.overs = 0;
	e.clips = 0;
	e.drRmsL = [];
	e.drRmsR = [];
	e.drPkL = [];
	e.drPkR = [];
	e.drCache = NaN;
	e.lraCache = [NaN, NaN, NaN];
	/* 2. tuning, key, chords, progression, mode, necklace */
	e.chromaSlow.fill(0);
	e.tonalSum.fill(0);
	e.tonalN = 0;
	e.tonalFlat = NaN;
	e.tonalRun = 0;
	e.tonalJudged = false;
	e.tonalShare = 1;
	e.tuneRe = 0;
	e.tuneIm = 0;
	e.tuneN = 0;
	engine_retune(e, 0);
	e.keyNow = ["", 0, 0, false];
	e.keyTop = [];
	e.chords = [];
	e.chordCand = "";
	e.chordCandN = 0;
	e.progHist = [];
	e.progNow = null;
	e.chromaTrack.fill(0);
	e.modeNow = null;
	engine_neck_clear(e);
	/* 3. tempo */
	e.votes.fill(0);
	e.bpmLocked = NaN;
	e.bpmFine = NaN;
	e.fineHist = [];
	e.bpmRaw = NaN;
	e.challenger = NaN;
	e.challengeN = 0;
	e.rawHist = [];
	e.onsetPeak = 0;
	e.swing = NaN;
	e.beatFrame = NaN;
	/* 4. long-term spectrum */
	e.lt.fill(0);
	e.ltInit = false;
	e.ltN = 0;
	e.heard = false;
}

/* the tempo as exactly as it is known: the comb's reading (engine_rhythm.ts)
 * once there is one, the lock (a whole BPM) before that */
export function engine_bpm_exact(e: t_engine): number
{
	return Number.isFinite(e.bpmFine) ? e.bpmFine : e.bpmLocked;
}
