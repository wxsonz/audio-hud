// audio-hud analysis engine. Pure TS (no DOM, no imports): runs in worker.ts and under `node --test`.
// Clocked by audio, never by frames: per sample (loudness, peaks), per 512-sample hop (spectra, features),
// per 100 ms block (loudness blocks, lane), per 0.5 s (tempo, key, LRA, DR).

export const RATE = 48000;
export const HOP = 512;
export const BLOCK = RATE / 10; // 100 ms
export const ROWS = 256; // log-frequency rows of a spectrogram column, row 0 = 20 Hz
export const FMIN = 20, FMAX = 20000;
export const LOG_SPAN = Math.log(FMAX / FMIN);
export const RADAR_BANDS = 72;
export const RADAR_FLOOR = -66;
export const NECK_SUB = 4; // necklace bins per step
export const ORATE = RATE / HOP; // onset function rate: 93.75 Hz
export const OLEN = ORATE * 8; // 8 s of onset function
export const BPM_MIN = 60, BPM_MAX = 260, NB = BPM_MAX - BPM_MIN + 1;
export const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
// tonal balance bands vs pink noise: name, lo Hz, hi Hz, word when hot, word when cold
export const BAL: [string, number, number, string, string][] = [
  ["sub", 20, 60, "boomy sub", "no sub"],
  ["bass", 60, 250, "boomy", "thin"],
  ["mud", 250, 500, "muddy", "scooped"],
  ["box", 500, 1000, "boxy", "hollow"],
  ["honk", 1000, 2000, "honky", "recessed"],
  ["pres", 2000, 5000, "harsh", "distant"],
  ["sib", 5000, 10000, "sibilant", "dull"],
  ["air", 10000, 20000, "airy/hissy", "closed"],
];
export const WIDTH_BANDS: [string, number, number][] = [["sub", 20, 120], ["low", 120, 500], ["mid", 500, 4000], ["high", 4000, 20000]];

export const rowEdge = (r: number): number => FMIN * Math.exp((LOG_SPAN * r) / ROWS);
export const rowFreq = (r: number): number => rowEdge(r + 0.5);
export const rowOfFreq = (f: number): number => (Math.log(f / FMIN) / LOG_SPAN) * ROWS - 0.5;

// ---------- helpers ----------
export const lufs = (e: number): number => -0.691 + 10 * Math.log10(e + 1e-20);
export const db = (a: number): number => 20 * Math.log10(a + 1e-12);
export const pdb = (p: number): number => 10 * Math.log10(p + 1e-20);
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const mean = (a: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return a.length ? s / a.length : 0;
};
const ease = (dt: number, tau: number): number => 1 - Math.exp(-dt / tau);
/** note name with octave (A4 = 440 Hz) and the deviation in cents */
export function noteOf(f: number, a4 = 440): [string, number] {
  const m = 69 + 12 * Math.log2(f / a4), n = Math.round(m);
  return [NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1), Math.round((m - n) * 100)];
}
/** Camelot wheel code: C major = 8B, A minor = 8A */
export function camelot(root: number, minor: boolean): string {
  const maj = minor ? (root + 3) % 12 : root;
  return `${(((7 * maj) % 12) + 7) % 12 + 1}${minor ? "A" : "B"}`;
}

// ---------- FFT: radix-2; analyse() carries L as real and R as imaginary in one complex transform ----------
export class FFT {
  n: number; half: number; rev: Uint32Array; cosT: Float64Array; sinT: Float64Array; win: Float64Array;
  re: Float64Array; im: Float64Array;
  // per-bin power, sum-calibrated: summing a sine's main lobe gives A², so a full-scale sine is 0 dB
  pL: Float64Array; pR: Float64Array; pM: Float64Array; pS: Float64Array; pSum: Float64Array;
  constructor(n: number) {
    this.n = n; this.half = n >> 1;
    const bits = Math.round(Math.log2(n));
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.cosT = new Float64Array(this.half); this.sinT = new Float64Array(this.half);
    for (let i = 0; i < this.half; i++) {
      this.cosT[i] = Math.cos((2 * Math.PI * i) / n);
      this.sinT[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    this.win = new Float64Array(n);
    for (let i = 0; i < n; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    this.re = new Float64Array(n); this.im = new Float64Array(n);
    const h1 = this.half + 1;
    this.pL = new Float64Array(h1); this.pR = new Float64Array(h1); this.pM = new Float64Array(h1);
    this.pS = new Float64Array(h1); this.pSum = new Float64Array(h1);
  }
  transform(re: Float64Array = this.re, im: Float64Array = this.im): void {
    const n = this.n, rev = this.rev, cosT = this.cosT, sinT = this.sinT;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const h = size >> 1, step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < h; k++) {
          const c = cosT[k * step], sn = sinT[k * step];
          const a = s + k, b = a + h;
          const xr = re[b] * c - im[b] * sn, xi = re[b] * sn + im[b] * c;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  }
  /** inverse transform in place (conjugate trick), scaled by 1/n */
  inverse(re: Float64Array, im: Float64Array): void {
    for (let i = 0; i < this.n; i++) im[i] = -im[i];
    this.transform(re, im);
    const s = 1 / this.n;
    for (let i = 0; i < this.n; i++) { re[i] *= s; im[i] = -im[i] * s; }
  }
  /** window the n frames before `end` from two rings, transform, unpack per-bin L/R/M/S power */
  analyse(ringL: Float32Array, ringR: Float32Array, end: number, mask: number): void {
    const n = this.n, win = this.win, re = this.re, im = this.im;
    for (let i = 0; i < n; i++) {
      const j = (end - n + i) & mask;
      re[i] = ringL[j] * win[i];
      im[i] = ringR[j] * win[i];
    }
    this.transform();
    const norm = 32 / (3 * n * n); // Hann: coherent gain 1/2, noise bandwidth 1.5 bins, one-sided
    for (let k = 0; k <= this.half; k++) {
      const nk = (n - k) & (n - 1);
      const ar = re[k], ai = im[k], br = re[nk], bi = -im[nk];
      const lr = (ar + br) / 2, li = (ai + bi) / 2; // X_L = (Z[k] + conj Z[N-k]) / 2
      const rr = (ai - bi) / 2, ri = (br - ar) / 2; // X_R = (Z[k] - conj Z[N-k]) / 2i
      const mr = (lr + rr) / 2, mi = (li + ri) / 2, sr = (lr - rr) / 2, si = (li - ri) / 2;
      const pl = (lr * lr + li * li) * norm, pr = (rr * rr + ri * ri) * norm;
      this.pL[k] = pl; this.pR[k] = pr;
      this.pM[k] = (mr * mr + mi * mi) * norm;
      this.pS[k] = (sr * sr + si * si) * norm;
      this.pSum[k] = (pl + pr) / 2;
    }
  }
}

// how each log row reads one FFT size: a weighted list of bins (overlap for wide rows, interpolation for narrow)
class RowMap {
  start: Int32Array; len: Int32Array; idx: Int32Array; wt: Float64Array;
  constructor(n: number) {
    const df = RATE / n, half = n / 2, idx: number[] = [], wt: number[] = [];
    this.start = new Int32Array(ROWS); this.len = new Int32Array(ROWS);
    for (let r = 0; r < ROWS; r++) {
      const lo = rowEdge(r) / df, hi = rowEdge(r + 1) / df;
      this.start[r] = idx.length;
      if (hi - lo < 1) { // narrower than a bin: interpolated density × width
        const c = (lo + hi) / 2, i0 = Math.min(half - 1, Math.floor(c)), u = c - i0, w = hi - lo;
        idx.push(i0, i0 + 1); wt.push((1 - u) * w, u * w);
      } else {
        for (let k = Math.max(0, Math.floor(lo + 0.5)); k <= Math.min(half, Math.ceil(hi - 0.5)); k++) {
          const ov = Math.min(hi, k + 0.5) - Math.max(lo, k - 0.5);
          if (ov > 0) { idx.push(k); wt.push(ov); }
        }
      }
      this.len[r] = idx.length - this.start[r];
    }
    this.idx = Int32Array.from(idx); this.wt = Float64Array.from(wt);
  }
}

// ---------- constants for per-sample meters ----------
// K-weighting (BS.1770, 48 kHz)
const KB1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], KA1 = [-1.69065929318241, 0.73248077421585];
const KA2 = [-1.99004745483398, 0.99007225036621];
// true peak: the BS.1770 Annex 2 example interpolator, 4 phases × 12 taps (phase offsets 1/8, 3/8, 5/8, 7/8)
const TP_H = [
  [0.0017089843750, 0.0109863281250, -0.0196533203125, 0.0332031250000, -0.0594482421875, 0.1373291015625,
    0.9721679687500, -0.1022949218750, 0.0476074218750, -0.0266113281250, 0.0148925781250, -0.0083007812500],
  [-0.0291748046875, 0.0292968750000, -0.0517578125000, 0.0891113281250, -0.1665039062500, 0.4650878906250,
    0.7797851562500, -0.2003173828125, 0.1015625000000, -0.0582275390625, 0.0330810546875, -0.0189208984375],
  [-0.0189208984375, 0.0330810546875, -0.0582275390625, 0.1015625000000, -0.2003173828125, 0.7797851562500,
    0.4650878906250, -0.1665039062500, 0.0891113281250, -0.0517578125000, 0.0292968750000, -0.0291748046875],
  [-0.0083007812500, 0.0148925781250, -0.0266113281250, 0.0476074218750, -0.1022949218750, 0.9721679687500,
    0.1373291015625, -0.0594482421875, 0.0332031250000, -0.0196533203125, 0.0109863281250, 0.0017089843750],
].map((h) => Float64Array.from(h));

// tempo prior: gentle preference for 140-ish and for tempos producers actually use
const COMMON = new Set([100, 110, 120, 124, 125, 126, 128, 130, 132, 135, 138, 140, 145, 150, 155, 160, 165,
  170, 172, 174, 175, 180, 185, 190, 195, 200, 210, 220, 230, 240, 250]);
export const PRIOR = Float64Array.from({ length: NB }, (_, i) => {
  const b = BPM_MIN + i;
  return Math.exp(-0.5 * (Math.log2(b / 140) / 0.9) ** 2) * (COMMON.has(b) ? 1.12 : 1);
});
const VOTE_DECAY = 0.93; // per 0.5 s update -> ~7 s memory
const SWITCH_UPDATES = 4, SWITCH_MARGIN = 1.15; // a challenger must win 2 s straight by 15%
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export type Lane = { m: number; s: number; p: number; lo: number; mid: number; hi: number };
export type Stats = {
  t: number; heard: boolean; level: number; gain: number;
  M: number; S: number; I: number; LRA: number; lraLo: number; lraHi: number; Mmax: number; Smax: number;
  TP: number; TPmax: number; SPK: number; SPKmax: number; PLR: number; PSR: number; DR: number; crest: number;
  overs: number; clips: number; hits: number;
  side: number; corr: number; monoLoss: number; lr: number; lowSide: number; widthBands: number[];
  centroid: number; rolloff: number; flatness: number; slope: number; cutoff: number; steep: boolean; bal: number[];
  bpm: number; bpmRaw: number; bpmConf: number; challenger: number; challengeN: number; stability: number;
  swing: number; meter: number; onsetRate: number; onsetPeak: number;
  chroma: number[]; chord: string; chordScore: number; chordTones: number[]; chords: string[];
  key: string; keyScore: number; keyRoot: number; keyMinor: boolean; camelot: string; relKey: string;
  keyTop: [string, number][]; tune: number; a4: number; bass: string; bassHz: number;
  chordRoot: number; chordQ: string; roman: string; func: string; kind: string; timeline: ChordStep[];
  prog: (Prog & { romans: string }) | null; mode: Mode | null; prof: number[]; neck: Neck | null;
};
export type TempoView = {
  votes: Float32Array; locked: number; raw: number; conf: number; challenger: number; challengeN: number;
  period: number; sinceBeat: number;
};

const TIER_N = [8192, 2048, 512]; // lows, mids, highs
const RING = 1 << 15;
const DR_BLOCK = RATE * 3;

export class Engine {
  spectral: boolean;
  gainLin = 1; gainDb = 0;
  ringL = new Float32Array(RING); ringR = new Float32Array(RING);
  n = 0; // frames processed (audio clock)
  // ---- per-sample state ----
  kst = new Float64Array(16);
  tpHL = new Float64Array(16); tpHR = new Float64Array(16); tpI = 0;
  blkSum = 0; blkN = 0; blkTp = 0; blkSpk = 0; blkSq = 0; blkHits = 0;
  cLR = 0; cLL = 0; cRR = 0;
  drSL = 0; drSR = 0; drPL = 0; drPR = 0; drN = 0;
  hitThresh = Infinity;
  // ---- loudness ----
  sub: number[] = []; // 100 ms K-weighted energies, last 30
  gated: number[] = []; shortTerm: number[] = [];
  tpBlocks = new Float64Array(30); spkBlocks = new Float64Array(30); sqBlocks = new Float64Array(30);
  hitBlocks = new Float64Array(10); blocks = 0;
  M = -Infinity; S = -Infinity; I = -Infinity; Mmax = -Infinity; Smax = -Infinity;
  tpMax = 0; spkMax = 0; overs = 0; clips = 0; corr = 0;
  drRmsL: number[] = []; drRmsR: number[] = []; drPkL: number[] = []; drPkR: number[] = [];
  lraCache: [number, number, number] = [NaN, NaN, NaN]; drCache = NaN;
  lanes: Lane[] = [];
  // ---- spectra ----
  ffts = TIER_N.map((n) => new FFT(n));
  maps = TIER_N.map((n) => new RowMap(n));
  tierW = new Float64Array(3 * ROWS);
  rLo = [0, 0, 0]; rHi = [0, 0, 0];
  tr = TIER_N.map(() => new Float64Array(4 * ROWS)); // per tier: row L,R,M,S
  rowL = new Float64Array(ROWS); rowR = new Float64Array(ROWS); rowM = new Float64Array(ROWS); rowS = new Float64Array(ROWS);
  lastCol = new Float32Array(ROWS);
  colCap = 512; colN = 0;
  colDb = new Float32Array(512 * ROWS); colDx = new Int8Array(512 * ROWS); colDy = new Int8Array(512 * ROWS);
  hops = 0; sinceHop = 0; slowAcc = 0; got8192 = false; silentHops = 0;
  // radar
  bandOf = new Uint8Array(ROWS); bandRows = new Float64Array(RADAR_BANDS);
  bL = new Float64Array(RADAR_BANDS); bR = new Float64Array(RADAR_BANDS); bM = new Float64Array(RADAR_BANDS); bS = new Float64Array(RADAR_BANDS);
  radarX = new Float32Array(RADAR_BANDS); radarY = new Float32Array(RADAR_BANDS); radarLev = new Float32Array(RADAR_BANDS).fill(-120);
  // features
  heard = false; level = -120;
  centroid = 1000; flatness = 0; rolloff = 8000;
  totL = 0; totR = 0; totM = 0; totS = 0; lowSide = 0; widthB = new Float64Array(4);
  balP = new Float64Array(BAL.length); balDev = new Array(BAL.length).fill(0);
  balRows: number[][] = []; widthRows: number[][] = [];
  lt = new Float64Array(ROWS); ltInit = false; // long-term row power (linear EMA)
  laneLo = 0; laneMid = 0; laneHi = 0; laneN = 0;
  // pitch
  pcOfBin = new Int8Array(4097); pcTune = 0;
  chromaFast = new Float64Array(12); chromaSlow = new Float64Array(12); chromaTmp = new Float64Array(12);
  tuneRe = 0; tuneIm = 0; tuneN = 0; bassHz = NaN;
  chordCand = ""; chordCandN = 0; chordNow: ChordHit = { name: "", score: 0, tones: [], root: 0, q: "maj" }; chords: string[] = [];
  progHist: { name: string; root: number; q: Quality; t: number }[] = []; progNow: (Prog & { romans: string; at: number }) | null = null;
  chromaTrack = new Float64Array(12); modeNow: Mode | null = null;
  neck: Float64Array[] = []; neckP = NaN; neckSteps = 16; neckAnchor = NaN; neckRot = 0; neckOff = 0;
  keyNow: [string, number, number, boolean] = ["", 0, 0, false]; keyTop: [string, number][] = [];
  // onsets / tempo
  prevLog = new Float64Array(1025); prevLogOk = false;
  onset = new Float64Array(OLEN); oCount = 0; odfOut: number[] = [];
  votes = new Float64Array(NB); bpmRaw = NaN; bpmRawConf = 0; bpmLocked = NaN; challenger = NaN; challengeN = 0;
  silentFor = 0; rawHist: number[] = [];
  beatFrame = NaN; // onset-function frame index of the last aligned beat
  pickedTo = 0; onsetTimes: number[] = []; onsetPeak = 0; swing = NaN; meter = 4;

  constructor(opts: { spectral?: boolean } = {}) {
    this.spectral = opts.spectral ?? true;
    for (let r = 0; r < ROWS; r++) {
      const f = rowFreq(r);
      const w0 = clamp(0.5 - 2 * Math.log2(f / 250), 0, 1), w2 = clamp(0.5 + 2 * Math.log2(f / 3000), 0, 1);
      this.tierW[r] = w0; this.tierW[ROWS + r] = 1 - w0 - w2; this.tierW[2 * ROWS + r] = w2;
      this.bandOf[r] = Math.min(RADAR_BANDS - 1, Math.floor((r * RADAR_BANDS) / ROWS));
      this.bandRows[this.bandOf[r]]++;
    }
    for (let t = 0; t < 3; t++) {
      let lo = ROWS, hi = -1;
      for (let r = 0; r < ROWS; r++) if (this.tierW[t * ROWS + r] > 0) { lo = Math.min(lo, r); hi = Math.max(hi, r); }
      this.rLo[t] = lo; this.rHi[t] = hi;
    }
    this.balRows = BAL.map(([, f0, f1]) => rowsIn(f0, f1));
    this.widthRows = WIDTH_BANDS.map(([, f0, f1]) => rowsIn(f0, f1));
    this.retune(0);
  }

  setGainDb(d: number): void {
    const g = Number.isFinite(d) ? clamp(d, -40, 40) : 0;
    // the volume reading lags the real change by up to a poll: peaks taken with the stale gain are fake, so drop them
    if (Math.abs(g - this.gainDb) > 0.5) {
      this.tpMax = 0; this.spkMax = 0; this.overs = 0; this.clips = 0; this.blkTp = 0; this.blkSpk = 0;
      this.tpBlocks.fill(0); this.spkBlocks.fill(0);
      const k = 10 ** ((g - this.gainDb) / 20); // the true-peak interpolator's history was taken at the old gain
      for (let i = 0; i < 16; i++) { this.tpHL[i] *= k; this.tpHR[i] *= k; }
    }
    this.gainDb = g;
    this.gainLin = 10 ** (this.gainDb / 20);
  }

  /** new track scope: everything that summarises "this track" starts over */
  reset(): void {
    this.gated = []; this.shortTerm = []; this.Mmax = -Infinity; this.Smax = -Infinity; this.I = -Infinity;
    this.tpMax = 0; this.spkMax = 0; this.overs = 0; this.clips = 0;
    this.drRmsL = []; this.drRmsR = []; this.drPkL = []; this.drPkR = []; this.drCache = NaN;
    this.lraCache = [NaN, NaN, NaN];
    this.chromaSlow.fill(0); this.tuneRe = 0; this.tuneIm = 0; this.tuneN = 0; this.retune(0);
    this.keyNow = ["", 0, 0, false]; this.keyTop = []; this.chords = []; this.chordCand = ""; this.chordCandN = 0;
    this.progHist = []; this.progNow = null; this.chromaTrack.fill(0); this.modeNow = null; this.neck = []; this.neckP = NaN;
    this.votes.fill(0); this.bpmLocked = NaN; this.bpmRaw = NaN; this.challenger = NaN; this.challengeN = 0;
    this.rawHist = []; this.onsetPeak = 0; this.swing = NaN; this.beatFrame = NaN;
    this.lt.fill(0); this.ltInit = false; this.heard = false;
  }

  push(f: Float32Array): void {
    const frames = f.length >> 1, g = this.gainLin, mask = RING - 1;
    const [h0, h1, h2, h3] = TP_H;
    const kst = this.kst, tpHL = this.tpHL, tpHR = this.tpHR, ringL = this.ringL, ringR = this.ringR;
    for (let i = 0; i < frames; i++) {
      const l = f[2 * i] * g, r = f[2 * i + 1] * g, j = this.n & mask;
      ringL[j] = l; ringR[j] = r; this.n++;
      const al = l < 0 ? -l : l, ar = r < 0 ? -r : r, a = al > ar ? al : ar;
      if (a > this.blkSpk) this.blkSpk = a;
      if (a > 1) this.overs++;
      if (a >= 0.9999) this.clips++;
      if (a >= this.hitThresh) this.blkHits++;
      // true peak (4x oversampled)
      const ti = (this.tpI = (this.tpI + 1) & 15);
      tpHL[ti] = l; tpHR[ti] = r;
      let tp = a;
      for (let p = 0; p < 4; p++) {
        const h = p === 0 ? h0 : p === 1 ? h1 : p === 2 ? h2 : h3;
        let x = 0, y = 0;
        for (let k = 0; k < 12; k++) {
          const q = (ti - k) & 15;
          x += tpHL[q] * h[k]; y += tpHR[q] * h[k];
        }
        if (x < 0) x = -x;
        if (y < 0) y = -y;
        if (x > tp) tp = x;
        if (y > tp) tp = y;
      }
      if (tp > this.blkTp) this.blkTp = tp;
      // K-weighted loudness
      const kl = kw(kst, l, 0), kr = kw(kst, r, 8);
      this.blkSum += kl * kl + kr * kr;
      this.blkSq += (l * l + r * r) / 2;
      this.cLR += l * r; this.cLL += l * l; this.cRR += r * r;
      // DR (TT meter) blocks
      this.drSL += l * l; this.drSR += r * r;
      if (al > this.drPL) this.drPL = al;
      if (ar > this.drPR) this.drPR = ar;
      if (++this.drN === DR_BLOCK) this.drBlock();
      if (this.spectral && ++this.sinceHop === HOP) { this.sinceHop = 0; this.hop(); }
      if (++this.blkN === BLOCK) this.block();
    }
  }

  // ---------- 100 ms block ----------
  block(): void {
    const e = this.blkSum / this.blkN, sub = this.sub;
    sub.push(e);
    if (sub.length > 30) sub.shift();
    const bi = this.blocks++ % 30;
    this.tpBlocks[bi] = this.blkTp; this.spkBlocks[bi] = this.blkSpk; this.sqBlocks[bi] = this.blkSq / this.blkN;
    this.hitBlocks[this.blocks % 10] = this.blkHits;
    let mx = 0;
    for (let i = 0; i < 30; i++) if (this.spkBlocks[i] > mx) mx = this.spkBlocks[i];
    this.hitThresh = mx > 0.003 ? mx * 0.944 : Infinity; // within 0.5 dB of the last 3 s peak
    if (this.blkTp > this.tpMax) this.tpMax = this.blkTp;
    if (this.blkSpk > this.spkMax) this.spkMax = this.blkSpk;
    const cd = Math.sqrt(this.cLL * this.cRR);
    if (cd > 1e-9) this.corr += (this.cLR / cd - this.corr) * ease(0.1, 0.3);
    if (sub.length >= 4) {
      const m4 = (sub[sub.length - 1] + sub[sub.length - 2] + sub[sub.length - 3] + sub[sub.length - 4]) / 4;
      this.M = lufs(m4);
      if (this.M > -70) { this.gated.push(m4); this.I = this.integrated(); }
      if (this.M > this.Mmax) this.Mmax = this.M;
    } else this.M = -Infinity;
    if (sub.length === 30) {
      const s30 = mean(sub);
      this.S = lufs(s30);
      if (this.S > -70) this.shortTerm.push(s30);
      if (this.S > this.Smax) this.Smax = this.S;
    } else this.S = -Infinity;
    const ln = this.laneN || 1;
    this.lanes.push({ m: this.M, s: this.S, p: db(this.blkTp), lo: pdb(this.laneLo / ln), mid: pdb(this.laneMid / ln), hi: pdb(this.laneHi / ln) });
    if (this.lanes.length > 600) this.lanes.splice(0, this.lanes.length - 600);
    if (this.blocks % 5 === 0) { this.lraCache = this.loudnessRange(); this.drCache = this.dynamicRange(); }
    this.laneLo = 0; this.laneMid = 0; this.laneHi = 0; this.laneN = 0;
    this.blkSum = 0; this.blkN = 0; this.blkTp = 0; this.blkSpk = 0; this.blkSq = 0; this.blkHits = 0;
    this.cLR = 0; this.cLL = 0; this.cRR = 0;
  }

  drBlock(): void {
    if (this.drSL + this.drSR > DR_BLOCK * 2e-8) { // skip silent blocks
      this.drRmsL.push(Math.sqrt((2 * this.drSL) / DR_BLOCK)); this.drRmsR.push(Math.sqrt((2 * this.drSR) / DR_BLOCK));
      this.drPkL.push(this.drPL); this.drPkR.push(this.drPR);
    }
    this.drSL = 0; this.drSR = 0; this.drPL = 0; this.drPR = 0; this.drN = 0;
  }

  integrated(): number {
    const g = this.gated;
    if (!g.length) return -Infinity;
    const rel = lufs(mean(g)) - 10;
    let s = 0, c = 0;
    for (const e of g) if (lufs(e) > rel) { s += e; c++; }
    return c ? lufs(s / c) : -Infinity;
  }

  // EBU Tech 3342: 10th..95th percentile of gated short-term loudness -> [LRA, low edge, high edge]
  loudnessRange(): [number, number, number] {
    const st = this.shortTerm;
    if (st.length < 20) return [NaN, NaN, NaN];
    const rel = lufs(mean(st)) - 20;
    const v = st.map(lufs).filter((x) => x > rel).sort((a, b) => a - b);
    if (v.length < 10) return [NaN, NaN, NaN];
    const lo = v[Math.floor(0.1 * (v.length - 1))], hi = v[Math.floor(0.95 * (v.length - 1))];
    return [hi - lo, lo, hi];
  }

  // TT DR meter: per channel, 2nd-highest 3 s block peak over the RMS (x√2) of the loudest 20% of blocks
  dynamicRange(): number {
    const ch = (rms: number[], pk: number[]): number => {
      if (rms.length < 2) return NaN;
      const r = [...rms].sort((a, b) => b - a), n = Math.max(1, Math.round(r.length * 0.2));
      let s = 0;
      for (let i = 0; i < n; i++) s += r[i] * r[i];
      const p = [...pk].sort((a, b) => b - a)[1];
      return db(p) - db(Math.sqrt(s / n));
    };
    const a = ch(this.drRmsL, this.drPkL), b = ch(this.drRmsR, this.drPkR);
    return Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : NaN;
  }

  // ---------- per hop: spectra and features ----------
  hop(): void {
    const end = this.n, mask = RING - 1, [f8, f2, f5] = this.ffts;
    this.hops++;
    // silence gate: after 1 s of digital silence (paused player) skip the FFTs; columns read as empty
    let pk = 0;
    for (let i = end - HOP; i < end; i++) { const j = i & mask, a = Math.max(Math.abs(this.ringL[j]), Math.abs(this.ringR[j])); if (a > pk) pk = a; }
    this.silentHops = pk < 3e-5 ? this.silentHops + 1 : 0;
    if (this.silentHops > ORATE) { this.silentHop(); return; }
    const do8 = !this.got8192 || (this.hops & 3) === 0; // 171 ms window: 23 Hz updates are plenty
    if (do8) { f8.analyse(this.ringL, this.ringR, end, mask); this.tierRows(0, f8); this.got8192 = true; }
    f2.analyse(this.ringL, this.ringR, end, mask); this.tierRows(1, f2);
    f5.analyse(this.ringL, this.ringR, end, mask); this.tierRows(2, f5);

    // combine tiers into the column
    const tw = this.tierW, [t0, t1, t2] = this.tr;
    const rowL = this.rowL, rowR = this.rowR, rowM = this.rowM, rowS = this.rowS;
    if (this.colN === this.colCap) { // nobody drained: drop the oldest half
      const keep = this.colCap >> 1, off = (this.colCap - keep) * ROWS;
      this.colDb.copyWithin(0, off); this.colDx.copyWithin(0, off); this.colDy.copyWithin(0, off);
      this.colN = keep;
    }
    const o = this.colN++ * ROWS;
    let lo = 0, mid = 0, hi = 0;
    this.bL.fill(0); this.bR.fill(0); this.bM.fill(0); this.bS.fill(0);
    for (let r = 0; r < ROWS; r++) {
      const w0 = tw[r], w1 = tw[ROWS + r], w2 = tw[2 * ROWS + r], q = r * 4;
      const L = w0 * t0[q] + w1 * t1[q] + w2 * t2[q];
      const R = w0 * t0[q + 1] + w1 * t1[q + 1] + w2 * t2[q + 1];
      const M = w0 * t0[q + 2] + w1 * t1[q + 2] + w2 * t2[q + 2];
      const S = w0 * t0[q + 3] + w1 * t1[q + 3] + w2 * t2[q + 3];
      rowL[r] = L; rowR[r] = R; rowM[r] = M; rowS[r] = S;
      const p = (L + R) / 2, d = pdb(p);
      this.lastCol[r] = d;
      this.colDb[o + r] = d;
      this.colDx[o + r] = Math.round(((R - L) / (R + L + 1e-20)) * 127);
      this.colDy[o + r] = Math.round(((M - S) / (M + S + 1e-20)) * 127);
      const f = rowFreq(r);
      if (f < 250) lo += p; else if (f < 4000) mid += p; else hi += p;
      const b = this.bandOf[r];
      this.bL[b] += L; this.bR[b] += R; this.bM[b] += M; this.bS[b] += S;
    }
    this.laneLo += lo; this.laneMid += mid; this.laneHi += hi; this.laneN++;
    this.radar();

    // level from the 2048 spectrum; silence keeps the last readings
    let sp = 0;
    const pSum2 = f2.pSum;
    for (let k = 1; k <= f2.half; k++) sp += pSum2[k];
    this.level = pdb(sp);
    this.onsetFrame(f2, sp);
    if (this.level < -70) return;
    this.heard = true;
    this.features(f2, do8 ? f8 : null);
  }

  silentHop(): void {
    if (this.colN === this.colCap) this.colN = this.colCap >> 1;
    const o = this.colN++ * ROWS;
    this.colDb.fill(-300, o, o + ROWS); this.colDx.fill(0, o, o + ROWS); this.colDy.fill(0, o, o + ROWS);
    this.lastCol.fill(-300); this.bL.fill(0); this.bR.fill(0); this.bM.fill(0); this.bS.fill(0);
    this.radar();
    this.level = -120; this.prevLogOk = false;
    this.onset[this.oCount++ % OLEN] = 0;
    this.odfOut.push(0);
    if (this.odfOut.length > 1000) this.odfOut.splice(0, this.odfOut.length - 1000);
    this.slowAcc += HOP;
    if (this.slowAcc >= RATE / 2) { this.slowAcc -= RATE / 2; this.slow(); }
  }

  tierRows(t: number, fft: FFT): void {
    const map = this.maps[t], out = this.tr[t], pL = fft.pL, pR = fft.pR, pM = fft.pM, pS = fft.pS;
    for (let r = this.rLo[t]; r <= this.rHi[t]; r++) {
      let L = 0, R = 0, M = 0, S = 0;
      const s = map.start[r], e = s + map.len[r];
      for (let i = s; i < e; i++) {
        const k = map.idx[i], w = map.wt[i];
        L += pL[k] * w; R += pR[k] * w; M += pM[k] * w; S += pS[k] * w;
      }
      const q = r * 4;
      out[q] = L; out[q + 1] = R; out[q + 2] = M; out[q + 3] = S;
    }
  }

  radar(): void {
    const dt = HOP / RATE, a = ease(dt, 0.05), norm = ROWS / RADAR_BANDS;
    for (let b = 0; b < RADAR_BANDS; b++) {
      const s = norm / this.bandRows[b], L = this.bL[b] * s, R = this.bR[b] * s, M = this.bM[b] * s, S = this.bS[b] * s;
      const x = (R - L) / (R + L + 1e-20); // balance: -1 left … +1 right
      const y = (M - S) / (M + S + 1e-20); // phase: +1 in phase (front) … -1 out of phase (back)
      const lev = pdb((L + R) / 2);
      const k = this.radarLev[b] < RADAR_FLOOR ? 1 : a; // a band waking from silence snaps to its direction
      this.radarX[b] += (x - this.radarX[b]) * k;
      this.radarY[b] += (y - this.radarY[b]) * k;
      this.radarLev[b] = Math.max(lev, this.radarLev[b] - 30 * dt);
    }
  }

  // spectral flux of the 2048 log spectrum (bins up to 11 kHz): the onset function for tempo and beats
  onsetFrame(f2: FFT, total: number): void {
    const K = Math.round(11000 / (RATE / f2.n)), floor = Math.max(1e-12, (total / f2.half) * 1e-4);
    let flux = 0, fl = 0, fm = 0, fh = 0;
    for (let k = 2; k <= K; k++) {
      const L = 10 * Math.log10(f2.pSum[k] + floor);
      if (this.prevLogOk) {
        const d = L - this.prevLog[k];
        if (d > 0) { flux += d; if (k <= 6) fl += d; else if (k <= 85) fm += d; else fh += d; } // <150 Hz · <2 kHz · above
      }
      this.prevLog[k] = L;
    }
    const v = this.prevLogOk ? Math.min(20, flux / (K - 1)) : 0;
    const ok = this.prevLogOk;
    this.prevLogOk = true;
    this.onset[this.oCount++ % OLEN] = v;
    if (ok) this.neckAdd(fl / 5, fm / 79, fh / Math.max(1, K - 85));
    this.odfOut.push(v);
    if (this.odfOut.length > 1000) this.odfOut.splice(0, this.odfOut.length - 1000);
    this.slowAcc += HOP;
    if (this.slowAcc >= RATE / 2) { this.slowAcc -= RATE / 2; this.slow(); }
  }

  // rhythm necklace: each layer's onset energy folded into the steps of one bar, continuously (≈8 s memory)
  neckAdd(lo: number, mid: number, hi: number): void {
    const bpm = this.bpmLocked;
    if (!Number.isFinite(bpm)) return;
    const steps = this.meter === 3 ? 12 : 16, P = (60 * ORATE) / bpm;
    if (P !== this.neckP || steps !== this.neckSteps || !this.neck.length) {
      this.neckP = P; this.neckSteps = steps; this.neckRot = 0;
      this.neckAnchor = Number.isFinite(this.beatFrame) ? this.beatFrame : this.oCount - 1;
      this.neck = [0, 1, 2].map(() => new Float64Array(steps * NECK_SUB));
    }
    // kept at NECK_SUB bins per step: the beat tracker's phase is rarely exact, and folding straight onto the 16 steps
    // splits every hit across two neighbours; neckView picks the sub-step offset that makes the pattern sharpest
    const R = steps * NECK_SUB, bar = (steps / 4) * P, pos = (((this.oCount - 1 - this.neckAnchor) % bar) + bar) % bar;
    const st = Math.floor((pos / bar) * R) % R, dec = Math.exp(-1 / (ORATE * 8)), v = [lo, mid, hi];
    for (let b = 0; b < 3; b++) { const a = this.neck[b]; for (let k = 0; k < R; k++) a[k] *= dec; a[st] += v[b]; }
  }

  /** fold the fine necklace onto `steps` steps, each step a window of NECK_SUB bins starting `off` bins early */
  neckFold(off: number): number[][] {
    const steps = this.neckSteps, R = steps * NECK_SUB;
    return this.neck.map((a) => Array.from({ length: steps }, (_, k) => {
      let x = 0;
      for (let j = 0; j < NECK_SUB; j++) x += a[(((k * NECK_SUB - off + j) % R) + R) % R];
      return x;
    }));
  }

  neckView(): Neck | null {
    if (!this.neck.length || !Number.isFinite(this.bpmLocked)) return null;
    const steps = this.neckSteps;
    // sharpest grid: the offset whose steps have the most uneven energy (sum of squares over the squared sum)
    let bestOff = this.neckOff, bestSh = -1;
    for (let off = 0; off < NECK_SUB; off++) {
      let sh = 0;
      for (const a of this.neckFold(off)) { let s1 = 0, s2 = 0; for (const x of a) { s1 += x; s2 += x * x; } sh += s1 > 0 ? s2 / (s1 * s1) : 0; }
      if (sh > bestSh * (off === this.neckOff ? 0.97 : 1.03) || bestSh < 0) { bestSh = sh; bestOff = off; } // a little hysteresis
    }
    this.neckOff = bestOff;
    const norm = this.neckFold(bestOff).map((a) => {
      let lo = Infinity, hi = -Infinity;
      for (const x of a) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
      return Array.from(a, (x) => (hi > lo ? (x - lo) / (hi - lo) : 0));
    });
    // step 0 = a strongest kick step; between equal kicks prefer the one without snare (beat 1 rarely has it);
    // keep the current rotation while it is still a candidate, so the picture doesn't spin
    const low = norm[0], mx = Math.max(...low), cand: number[] = [];
    for (let k = 0; k < steps; k++) if (low[k] >= 0.9 * mx) cand.push(k);
    if (!cand.includes(this.neckRot)) {
      let bv = Infinity;
      for (const k of cand) { const v = norm[1][k] + norm[2][k]; if (v < bv) { bv = v; this.neckRot = k; } }
    }
    const r = this.neckRot, bands = norm.map((a) => a.map((_, k) => a[(k + r) % steps]));
    const active = bands.map((a) => {
      const mu = a.reduce((x, y) => x + y, 0) / steps;
      return a.map((x, k) => (x >= 0.55 && x > mu + 0.15 ? k : -1)).filter((k) => k >= 0);
    });
    const bar = (steps / 4) * this.neckP, pos0 = this.neckAnchor + ((r - this.neckOff / NECK_SUB) * bar) / steps;
    const sinceBar = ((((this.oCount - 1 - pos0) % bar) + bar) % bar) / ORATE;
    return { steps, bands, active, ...nameNecklace(active, steps), sinceBar, barS: bar / ORATE };
  }

  features(f2: FFT, f8: FFT | null): void {
    const dt = HOP / RATE, a = ease(dt, 0.3), slow = ease(dt, 1.5), df2 = RATE / f2.n;
    // centroid, flatness, rolloff (2048)
    let sp = 0, sfp = 0, sLog = 0, sLin = 0, nLog = 0;
    for (let k = 1; k <= f2.half; k++) {
      const p = f2.pSum[k], f = k * df2;
      sp += p; sfp += p * f;
      if (f >= 100 && f <= 16000) { sLog += Math.log(p + 1e-20); sLin += p; nLog++; }
    }
    let acc = 0, roll = f2.half * df2;
    for (let k = 1; k <= f2.half; k++) { acc += f2.pSum[k]; if (acc >= 0.95 * sp) { roll = k * df2; break; } }
    this.centroid += (sfp / sp - this.centroid) * a;
    this.flatness += (Math.exp(sLog / nLog) / (sLin / nLog + 1e-30) - this.flatness) * a;
    this.rolloff += (roll - this.rolloff) * a;
    // stereo totals and per-band width, from the rows
    let L = 0, R = 0, M = 0, S = 0;
    for (let r = 0; r < ROWS; r++) { L += this.rowL[r]; R += this.rowR[r]; M += this.rowM[r]; S += this.rowS[r]; }
    this.totL += (L - this.totL) * a; this.totR += (R - this.totR) * a; this.totM += (M - this.totM) * a; this.totS += (S - this.totS) * a;
    const aw = ease(dt, 1);
    this.widthRows.forEach((rows, i) => {
      let m = 0, s = 0;
      for (const r of rows) { m += this.rowM[r]; s += this.rowS[r]; }
      if (m + s > 1e-12) this.widthB[i] += (s / (m + s) - this.widthB[i]) * aw;
    });
    this.lowSide = this.widthB[0];
    // tonal balance vs pink (rows are pink-flat, so a band's mean row power is its level per octave)
    this.balRows.forEach((rows, b) => {
      let s = 0;
      for (const r of rows) s += (this.rowL[r] + this.rowR[r]) / 2;
      this.balP[b] += (s / rows.length - this.balP[b]) * slow;
    });
    const balDb = Array.from(this.balP, (p) => pdb(p)), ref = mean(balDb);
    this.balDev = balDb.map((v) => v - ref);
    // long-term spectrum (cutoff, slope)
    const al = this.ltInit ? ease(dt, 4) : 1;
    for (let r = 0; r < ROWS; r++) this.lt[r] += ((this.rowL[r] + this.rowR[r]) / 2 - this.lt[r]) * al;
    this.ltInit = true;
    if (f8) this.pitch(f8);
    if (this.hops % 8 === 0) this.chordStep();
  }

  retune(cents: number): void {
    this.pcTune = cents;
    const df = RATE / 8192, ref = 440 * 2 ** (cents / 1200);
    for (let k = 0; k <= 4096; k++) {
      const f = k * df;
      this.pcOfBin[k] = f >= 100 && f <= 5000 ? (((Math.round(12 * Math.log2(f / ref)) % 12) + 12 + 9) % 12) : -1;
    }
  }

  // chroma, tuning and bass note from the 8192 spectrum
  pitch(f8: FFT): void {
    const dt = (4 * HOP) / RATE, p = f8.pSum, df = RATE / 8192;
    const ct = this.chromaTmp;
    ct.fill(0);
    for (let k = 17; k <= 854; k++) { const pc = this.pcOfBin[k]; if (pc >= 0) ct[pc] += Math.sqrt(p[k]); }
    let mx = 0;
    for (let i = 0; i < 12; i++) if (ct[i] > mx) mx = ct[i];
    mx = mx || 1;
    const af = ease(dt, 0.4), as = ease(dt, 10);
    for (let i = 0; i < 12; i++) {
      this.chromaFast[i] += (ct[i] / mx - this.chromaFast[i]) * af;
      this.chromaSlow[i] += (ct[i] / mx - this.chromaSlow[i]) * as;
      this.chromaTrack[i] += ct[i] / mx; // whole-track pitch-class profile (mode)
    }
    // tuning: deviation of spectral peaks (200-2000 Hz) from the 12-TET grid, as a weighted circular mean
    let pmax = 0;
    for (let k = 34; k <= 342; k++) if (p[k] > pmax) pmax = p[k];
    let re = 0, im = 0, wsum = 0;
    for (let k = 35; k <= 341; k++) {
      const b = p[k];
      if (b < pmax * 1e-3 || b <= p[k - 1] || b < p[k + 1]) continue;
      const la = Math.log(p[k - 1] + 1e-30), lb = Math.log(b + 1e-30), lc = Math.log(p[k + 1] + 1e-30);
      const den = la - 2 * lb + lc, d = den !== 0 ? clamp((0.5 * (la - lc)) / den, -0.5, 0.5) : 0;
      const cents = 1200 * Math.log2(((k + d) * df) / 440), dev = cents - 100 * Math.round(cents / 100);
      const w = Math.sqrt(b);
      re += w * Math.cos((2 * Math.PI * dev) / 100); im += w * Math.sin((2 * Math.PI * dev) / 100); wsum += w;
    }
    if (wsum > 0) {
      const at = ease(dt, 6);
      this.tuneRe += (re / wsum - this.tuneRe) * at; this.tuneIm += (im / wsum - this.tuneIm) * at; this.tuneN++;
      const t = this.tune();
      if (Math.abs(t - this.pcTune) > 4) this.retune(t);
    }
    // bass note: strongest peak 30-250 Hz, if it stands out
    let kb = -1, pb = 0;
    for (let k = 6; k <= 43; k++) if (p[k] > pb && p[k] >= p[k - 1] && p[k] >= p[k + 1]) { pb = p[k]; kb = k; }
    let tot = 0;
    for (let k = 1; k <= 4096; k++) tot += p[k];
    if (kb > 0 && pb > tot * 0.02) {
      const la = Math.log(p[kb - 1] + 1e-30), lb = Math.log(pb + 1e-30), lc = Math.log(p[kb + 1] + 1e-30);
      const den = la - 2 * lb + lc, d = den !== 0 ? clamp((0.5 * (la - lc)) / den, -0.5, 0.5) : 0;
      this.bassHz = (kb + d) * df;
    }
  }

  tune(): number {
    return this.tuneN ? (100 / (2 * Math.PI)) * Math.atan2(this.tuneIm, this.tuneRe) : 0;
  }

  chordStep(): void {
    const [k, ks, kr, km] = this.keyNow, c = bestChord(this.chromaFast, k && ks >= 0.5 ? [kr, km] : undefined);
    this.chordNow = c;
    const name = c.score > 0.6 ? c.name : "";
    if (name === this.chordCand) this.chordCandN++; else { this.chordCand = name; this.chordCandN = 1; }
    if (name && this.chordCandN === 6 && this.chords[this.chords.length - 1] !== name) { // held ~0.5 s
      const h = this.progHist, t = this.n / RATE - 0.5, L = h.length;
      // A → brief B → A again: B was a misread (relative chord, melody note), not a change; drop it instead of logging A twice
      if (L >= 2 && h[L - 2].name === name && t - h[L - 1].t < 0.8 && h[L - 1].t - h[L - 2].t > 2 * (t - h[L - 1].t)) {
        h.pop(); this.chords.pop(); // chords and progHist are pushed together, so both now end on A
        return;
      }
      this.chords.push(name);
      if (this.chords.length > 4) this.chords.shift();
      this.progHist.push({ name, root: c.root, q: c.q, t });
      if (this.progHist.length > 12) this.progHist.shift();
    }
  }

  // ---------- every 0.5 s of audio ----------
  slow(): void {
    this.updateTempo();
    this.updateBeat();
    this.rhythmExtras();
    if (this.heard) this.keyNow = this.bestKey();
    this.theory();
  }

  // progression and mode, both read against the current key
  theory(): void {
    const [key, ks, root, minor] = this.keyNow, now = this.n / RATE;
    if (!key || ks < 0.5) return;
    const rel = minor ? (root + 3) % 12 : root; // relative-major tonic: minor-key songs match the same patterns
    const toks = this.progHist.map((c) => [(((c.root - rel) % 12) + 12) % 12, c.q === "sus4" || c.q === "sus2" ? "s" : qcls(c.q)] as [number, string]);
    let p = matchProgression(toks);
    if (!p) { // most songs loop chords nobody named: show the loop itself (two full turns of a 2–4 chord cycle)
      const per = findLoop(toks);
      if (per) p = { name: "loop", jp: "", pat: "", loop: true, unnamed: true, span: per };
    }
    if (p) {
      const m = p.span ?? p.pat.split(" ").length;
      this.progNow = { ...p, romans: this.progHist.slice(-m).map((c) => romanOf(root, minor, c.root, c.q).roman).join("–"), at: now };
    } else if (this.progNow && now - this.progNow.at > 10) this.progNow = null;
    let tot = 0;
    for (const x of this.chromaTrack) tot += x;
    if (tot > 20) this.modeNow = modeOf(this.chromaTrack, root, minor);
  }

  // detrended onset function of the last `len` frames (local mean removed, half-wave rectified)
  odfWindow(len: number): Float64Array {
    const x = new Float64Array(len), cs = new Float64Array(len + 1);
    for (let i = 0; i < len; i++) { x[i] = this.onset[(this.oCount - len + i) % OLEN]; cs[i + 1] = cs[i] + x[i]; }
    const y = new Float64Array(len);
    for (let i = 0; i < len; i++) {
      const a = Math.max(0, i - 8), b = Math.min(len, i + 9);
      y[i] = Math.max(0, x[i] - (cs[b] - cs[a]) / (b - a));
    }
    return y;
  }

  tempoScores(): Float64Array | null {
    const len = Math.min(this.oCount, OLEN); // first guess after 4 s, full 8 s window once available
    if (len < ORATE * 4) return null;
    const x = this.odfWindow(len), m = mean(x);
    let e0 = 0;
    for (let i = 0; i < len; i++) { x[i] -= m; e0 += x[i] * x[i]; }
    if (e0 < 1e-6) return null;
    const maxLag = Math.ceil(((60 * ORATE) / BPM_MIN) * 2) + 2;
    const ac = new Float64Array(maxLag + 2);
    for (let l = 1; l <= maxLag; l++) {
      let s = 0;
      for (let i = 0; i + l < len; i++) s += x[i] * x[i + l];
      ac[l] = s / e0;
    }
    const acAt = (lag: number): number => { const i = Math.floor(lag), u = lag - i; return ac[i] * (1 - u) + ac[i + 1] * u; };
    const s = new Float64Array(NB);
    for (let i = 0; i < NB; i++) { // comb over the metrical ladder: the beat, its half-bar AND its subdivision must agree
      const lag = (60 * ORATE) / (BPM_MIN + i);
      // the subdivision term rejects cross-rhythms: a tresillo's dotted-eighth stream (3+3+2) repeats every 3 sixteenths
      // but has nothing at half that spacing, while a real beat carries its eighths (hot jazz / tango / samba trap)
      s[i] = Math.max(0, acAt(lag) + 0.5 * acAt(2 * lag) + 0.5 * acAt(lag / 2)) / 2;
    }
    return s;
  }

  updateTempo(): void {
    let loud = 0; // quiet = the whole last half second is silent (a 100 ms gap between hits is not silence)
    for (let i = Math.max(0, this.sub.length - 5); i < this.sub.length; i++) loud = Math.max(loud, this.sub[i]);
    const quiet = lufs(loud) < -60;
    if (quiet) { // silence: forget the song after 3 s so the next one starts fresh
      this.silentFor += 0.5;
      if (this.silentFor >= 3 && this.oCount > 0) {
        this.votes.fill(0); this.onset.fill(0); this.oCount = 0; this.prevLogOk = false; this.pickedTo = 0;
        this.bpmLocked = NaN; this.bpmRaw = NaN; this.challengeN = 0; this.challenger = NaN; this.beatFrame = NaN; this.neckP = NaN;
      }
      return;
    }
    this.silentFor = 0;
    const s = this.tempoScores();
    if (!s) return;
    let rb = 0, rs = -1;
    for (let i = 0; i < NB; i++) if (s[i] * PRIOR[i] > rs) { rs = s[i] * PRIOR[i]; rb = i; }
    const a = rb > 0 ? s[rb - 1] * PRIOR[rb - 1] : rs, c = rb < NB - 1 ? s[rb + 1] * PRIOR[rb + 1] : rs;
    const off = a - 2 * rs + c !== 0 ? clamp((0.5 * (a - c)) / (a - 2 * rs + c), -0.5, 0.5) : 0;
    this.bpmRaw = BPM_MIN + rb + off;
    this.bpmRawConf = s[rb];
    this.rawHist.push(this.bpmRaw);
    if (this.rawHist.length > 16) this.rawHist.shift();
    for (let i = 0; i < NB; i++) this.votes[i] = this.votes[i] * VOTE_DECAY + s[i];
    const score = (b: number): number => this.votes[b - BPM_MIN] * PRIOR[b - BPM_MIN];
    let wb = BPM_MIN, ws = -1;
    for (let b = BPM_MIN; b <= BPM_MAX; b++) if (score(b) > ws) { ws = score(b); wb = b; }
    if (!Number.isFinite(this.bpmLocked)) {
      if (this.bpmRawConf > 0.1) this.bpmLocked = wb;
    } else if (wb !== this.bpmLocked) {
      if (wb === this.challenger) this.challengeN++; else { this.challenger = wb; this.challengeN = 1; }
      if (this.challengeN >= SWITCH_UPDATES && score(wb) > SWITCH_MARGIN * score(this.bpmLocked)) {
        this.bpmLocked = wb; this.challengeN = 0;
      }
    } else this.challengeN = 0;
  }

  // beat grid: where in the period the onsets line up
  updateBeat(): void {
    const bpm = this.bpmLocked;
    if (!Number.isFinite(bpm) || this.oCount < ORATE * 4) { this.beatFrame = NaN; return; }
    const P = (60 * ORATE) / bpm, span = ORATE * 4, o = this.onset;
    let best = 0, bestS = -1;
    for (let ph = 0; ph < P; ph += 0.5) {
      let s = 0;
      for (let t = ph; t < span; t += P) s += o[(((this.oCount - 1 - Math.round(t)) % OLEN) + OLEN) % OLEN];
      if (s > bestS) { bestS = s; best = ph; }
    }
    this.beatFrame = this.oCount - 1 - best;
    if (Number.isFinite(this.neckAnchor) && this.neckP > 0) { // keep the bar grid on the beat (shift < half a beat)
      let d = (((this.beatFrame - this.neckAnchor) % this.neckP) + this.neckP) % this.neckP;
      if (d > this.neckP / 2) d -= this.neckP;
      this.neckAnchor += d;
    }
  }

  rhythmExtras(): void {
    const o = this.onset, n = this.oCount;
    // onset picking: local max over ±3 frames, above mean + 1σ of the surrounding second
    const from = Math.max(this.pickedTo, n - OLEN + 100, 100), to = n - 4;
    for (let t = from; t <= to; t++) {
      const v = o[t % OLEN];
      if (v < 0.5) continue;
      let isMax = true;
      for (let d = -3; d <= 3 && isMax; d++) if (d && o[(t + d) % OLEN] > v) isMax = false;
      if (!isMax) continue;
      let s = 0, s2 = 0;
      for (let i = t - 94; i <= t + 3; i++) { const x = o[i % OLEN]; s += x; s2 += x * x; }
      const m = s / 98, sd = Math.sqrt(Math.max(0, s2 / 98 - m * m));
      if (v > m + sd) this.onsetTimes.push(t / ORATE);
    }
    this.pickedTo = Math.max(this.pickedTo, to + 1);
    const now = n / ORATE;
    while (this.onsetTimes.length && this.onsetTimes[0] < now - 4) this.onsetTimes.shift();
    let last1 = 0;
    for (const t of this.onsetTimes) if (t >= now - 1) last1++;
    if (last1 > this.onsetPeak) this.onsetPeak = last1;
    // swing (8ths): where the off-beat onset energy sits inside the beat, folded over the last 8 s
    const bpm = this.bpmLocked;
    if (!Number.isFinite(bpm) || !Number.isFinite(this.beatFrame) || n < OLEN) { this.swing = NaN; return; }
    const P = (60 * ORATE) / bpm, hist = new Float64Array(24);
    for (let t = n - OLEN; t < n; t++) {
      const pos = ((((t - this.beatFrame) % P) + P) % P) / P;
      hist[Math.min(23, Math.floor(pos * 24))] += o[t % OLEN];
    }
    let hb = 0, hmax = 0, omax = 0, ob = 9;
    for (let i = 0; i < 24; i++) if (hist[i] > hmax) { hmax = hist[i]; hb = i; }
    for (let i = 9; i <= 19; i++) if (hist[i] > omax) { omax = hist[i]; ob = i; }
    void hb;
    if (omax < 0.25 * hmax) { this.swing = NaN; } else {
      const a = hist[ob - 1], c = hist[ob + 1], den = a - 2 * omax + c;
      const d = den !== 0 ? clamp((0.5 * (a - c)) / den, -0.5, 0.5) : 0;
      this.swing = ((ob + 0.5 + d) / 24) * 100;
    }
    // meter: does the onset function repeat every 3 or every 4 beats?
    const len = OLEN, x = this.odfWindow(len), m = mean(x);
    let e0 = 0;
    for (let i = 0; i < len; i++) { x[i] -= m; e0 += x[i] * x[i]; }
    const acAt = (lag: number): number => {
      let s = 0;
      const L0 = Math.floor(lag), u = lag - L0;
      for (let i = 0; i + L0 + 1 < len; i++) s += x[i] * (x[i + L0] * (1 - u) + x[i + L0 + 1] * u);
      return s / (e0 || 1);
    };
    if (4 * P < len - 50) this.meter = acAt(3 * P) > acAt(4 * P) * 1.3 ? 3 : 4; // most music is 4/4: 3 has to win clearly
  }

  bestKey(): [string, number, number, boolean] {
    const cs = this.chromaSlow;
    const corr = (prof: number[], r: number): number => {
      let mx = 0, mp = 0;
      for (let i = 0; i < 12; i++) { mx += cs[(i + r) % 12]; mp += prof[i]; }
      mx /= 12; mp /= 12;
      let sxy = 0, sxx = 0, syy = 0;
      for (let i = 0; i < 12; i++) {
        const x = cs[(i + r) % 12] - mx, y = prof[i] - mp;
        sxy += x * y; sxx += x * x; syy += y * y;
      }
      return sxy / Math.sqrt(sxx * syy + 1e-12);
    };
    const all: [string, number, number, boolean][] = [];
    for (let r = 0; r < 12; r++) {
      all.push([`${NOTES[r]} major`, corr(KS_MAJ, r), r, false]);
      all.push([`${NOTES[r]} minor`, corr(KS_MIN, r), r, true]);
    }
    all.sort((a, b) => b[1] - a[1]);
    this.keyTop = all.slice(0, 3).map(([k, s]) => [k, s]);
    return all[0];
  }

  // ---------- outputs ----------
  takeCols(): { n: number; db: Float32Array; dx: Int8Array; dy: Int8Array } | null {
    if (!this.colN) return null;
    const len = this.colN * ROWS;
    const out = { n: this.colN, db: this.colDb.slice(0, len), dx: this.colDx.slice(0, len), dy: this.colDy.slice(0, len) };
    this.colN = 0;
    return out;
  }
  takeOdf(): Float32Array | null {
    if (!this.odfOut.length) return null;
    const v = Float32Array.from(this.odfOut);
    this.odfOut = [];
    return v;
  }
  takeLanes(): Lane[] {
    const l = this.lanes;
    this.lanes = [];
    return l;
  }

  tempoView(): TempoView {
    const v = new Float32Array(NB);
    let mx = 1e-9;
    for (let i = 0; i < NB; i++) mx = Math.max(mx, this.votes[i] * PRIOR[i]);
    for (let i = 0; i < NB; i++) v[i] = (this.votes[i] * PRIOR[i]) / mx;
    const period = Number.isFinite(this.bpmLocked) ? 60 / this.bpmLocked : NaN;
    // the beat grid frame is the end of its hop; audio time now = n / RATE
    const since = Number.isFinite(this.beatFrame) ? this.n / RATE - ((this.beatFrame + 1) * HOP) / RATE : NaN;
    return { votes: v, locked: this.bpmLocked, raw: this.bpmRaw, conf: this.bpmRawConf, challenger: this.challenger,
      challengeN: this.challengeN, period, sinceBeat: since };
  }

  snapshot(): Stats {
    const [LRA, lraLo, lraHi] = this.lraCache;
    // peaks over the last 400 ms (current) and 3 s (PSR, crest)
    let tp4 = 0, spk4 = 0, tp30 = 0, spk30 = 0, sq30 = 0;
    for (let k = 0; k < 30; k++) {
      const i = (((this.blocks - 1 - k) % 30) + 30) % 30;
      if (k < 4) { tp4 = Math.max(tp4, this.tpBlocks[i]); spk4 = Math.max(spk4, this.spkBlocks[i]); }
      tp30 = Math.max(tp30, this.tpBlocks[i]); spk30 = Math.max(spk30, this.spkBlocks[i]); sq30 += this.sqBlocks[i];
    }
    let hits = 0;
    for (let i = 0; i < 10; i++) hits += this.hitBlocks[i];
    const side = this.totS / (this.totM + this.totS + 1e-20);
    const monoLoss = pdb((this.totL + this.totR) / 2) - pdb(this.totM), lr = pdb(this.totR) - pdb(this.totL);
    // slope: least squares of long-term row level vs octave, 100 Hz-10 kHz (rows are pink-flat; -3 = per-Hz pink)
    let sx = 0, sy = 0, sxx = 0, sxy = 0, ns = 0;
    for (let r = 0; r < ROWS; r++) {
      const f = rowFreq(r);
      if (f < 100 || f > 10000) continue;
      const x = Math.log2(f / 1000), y = pdb(this.lt[r]);
      sx += x; sy += y; sxx += x * x; sxy += x * y; ns++;
    }
    const slope = this.ltInit ? (ns * sxy - sx * sy) / (ns * sxx - sx * sx) - 3 : NaN;
    // cutoff: highest row whose long-term level is within 35 dB of the 1-8 kHz average; steep = brick wall
    let cutoff = NaN, steep = false;
    if (this.ltInit) {
      let ref = 0, nr = 0;
      const L = Array.from(this.lt, (p) => pdb(p));
      for (let r = 0; r < ROWS; r++) { const f = rowFreq(r); if (f >= 1000 && f <= 8000) { ref += L[r]; nr++; } }
      ref /= nr;
      for (let r = ROWS - 3; r > 2; r--) {
        if (L[r] > ref - 35 && L[r - 1] > ref - 35 && L[r - 2] > ref - 35) {
          cutoff = rowFreq(r);
          steep = r < ROWS - 7 && L[r - 6] - L[r + 6] > 25;
          break;
        }
      }
    }
    const { name: chord, score: chordScore, tones: chordTones, root: chordRoot, q: chordQ } = this.chordNow;
    const [key, keyScore, keyRoot, keyMinor] = this.keyNow;
    const tune = this.tune();
    const bassOk = Number.isFinite(this.bassHz);
    const I = this.I, TPmax = db(this.tpMax), S = this.S;
    let stab = NaN;
    if (this.rawHist.length >= 4) {
      const m = mean(this.rawHist);
      stab = Math.sqrt(mean(this.rawHist.map((v) => (v - m) ** 2)));
    }
    return {
      t: this.n / RATE, heard: this.heard, level: this.level, gain: this.gainDb,
      M: this.M, S, I, LRA, lraLo, lraHi, Mmax: this.Mmax, Smax: this.Smax,
      TP: db(tp4), TPmax, SPK: db(spk4), SPKmax: db(this.spkMax),
      PLR: TPmax - I, PSR: db(tp30) - S, DR: this.drCache, crest: db(spk30) - pdb(sq30 / 30),
      overs: this.overs, clips: this.clips, hits,
      side, corr: this.corr, monoLoss, lr, lowSide: this.lowSide, widthBands: Array.from(this.widthB),
      centroid: this.centroid, rolloff: this.rolloff, flatness: this.flatness, slope, cutoff, steep, bal: [...this.balDev],
      bpm: this.bpmLocked, bpmRaw: this.bpmRaw, bpmConf: this.bpmRawConf, challenger: this.challenger,
      challengeN: this.challengeN, stability: stab, swing: this.swing, meter: this.meter,
      onsetRate: this.onsetTimes.length / 4, onsetPeak: this.onsetPeak,
      chroma: Array.from(this.chromaFast), chord, chordScore, chordTones, chords: [...this.chords],
      key, keyScore, keyRoot, keyMinor, camelot: key ? camelot(keyRoot, keyMinor) : "",
      relKey: key ? (keyMinor ? `${NOTES[(keyRoot + 3) % 12]} major` : `${NOTES[(keyRoot + 9) % 12]} minor`) : "",
      keyTop: this.keyTop.map(([k, s]) => [k, s] as [string, number]),
      tune, a4: 440 * 2 ** (tune / 1200), bass: bassOk ? noteOf(this.bassHz)[0] : "", bassHz: this.bassHz,
      chordRoot, chordQ, ...this.theoryView(chordRoot, chordQ, chordScore),
    };
  }

  theoryView(root: number, q: Quality, score: number): Pick<Stats, "roman" | "func" | "kind" | "timeline" | "prog" | "mode" | "prof" | "neck"> {
    const [key, ks, kr, minor] = this.keyNow, now = this.n / RATE, keyOk = !!key && ks > 0.5;
    const r = keyOk && score > 0.6 ? romanOf(kr, minor, root, q) : { roman: "", func: "", kind: "" };
    const h = this.progHist.slice(-8);
    const timeline = keyOk ? h.map((c, i) => ({ name: c.name, ...romanOf(kr, minor, c.root, c.q), dur: (i + 1 < h.length ? h[i + 1].t : now) - c.t })) : [];
    let tot = 0;
    for (const x of this.chromaTrack) tot += x;
    const prog = this.progNow ? { name: this.progNow.name, jp: this.progNow.jp, pat: this.progNow.pat, loop: this.progNow.loop, approx: !!this.progNow.approx, unnamed: !!this.progNow.unnamed, romans: this.progNow.romans } : null;
    return { ...r, timeline, prog, mode: keyOk ? this.modeNow : null, prof: Array.from(this.chromaTrack, (x) => (tot ? x / tot : 0)), neck: this.neckView() };
  }
}

function rowsIn(f0: number, f1: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < ROWS; r++) { const f = rowFreq(r); if (f >= f0 && f < f1) out.push(r); }
  return out;
}

function kw(s: Float64Array, x: number, o: number): number {
  const y = KB1[0] * x + KB1[1] * s[o] + KB1[2] * s[o + 1] - KA1[0] * s[o + 2] - KA1[1] * s[o + 3];
  s[o + 1] = s[o]; s[o] = x; s[o + 3] = s[o + 2]; s[o + 2] = y;
  const z = y - 2 * s[o + 4] + s[o + 5] - KA2[0] * s[o + 6] - KA2[1] * s[o + 7];
  s[o + 5] = s[o + 4]; s[o + 4] = y; s[o + 7] = s[o + 6]; s[o + 6] = z;
  return z;
}

// ---------- theory: chords with sevenths, roman numerals, named progressions, modes, rhythm necklaces ----------
export type Quality = "maj" | "min" | "7" | "maj7" | "m7" | "m7b5" | "dim" | "sus4" | "sus2" | "aug";
// quality, suffix, intervals, weight (richer chords pay a little, so a plain triad never reads as a 7th by accident)
const CHORD_T: [Quality, string, number[], number][] = [
  ["maj", "", [0, 4, 7], 1], ["min", "m", [0, 3, 7], 1],
  ["7", "7", [0, 4, 7, 10], 0.97], ["maj7", "maj7", [0, 4, 7, 11], 0.97], ["m7", "m7", [0, 3, 7, 10], 0.97],
  ["m7b5", "m7♭5", [0, 3, 6, 10], 0.94], ["dim", "dim", [0, 3, 6], 0.93], ["sus4", "sus4", [0, 5, 7], 0.93],
  ["sus2", "sus2", [0, 2, 7], 0.93], ["aug", "aug", [0, 4, 8], 0.9],
];
export type ChordHit = { name: string; score: number; tones: number[]; root: number; q: Quality };
/** best chord template for a 12-bin chroma (cosine similarity × template weight).
 *  A 7th chord is only named when all four of its notes clearly stand out of the background: in a dense mix the chroma is flat enough that
 *  a 4-note template always fits a little better than a triad. With a key (`key` = [root, minor]), chords that belong to
 *  it (diatonic, secondary dominants) are preferred a little over borrowed ones, and those over chromatic misreads. */
export function bestChord(raw: ArrayLike<number>, key?: [number, boolean]): ChordHit {
  // contrast: in a dense mix every pitch class is "somewhat" present; only what rises above the median counts
  const med = Array.from(raw).sort((a, b) => a - b)[6], chroma = Array.from(raw, (x) => Math.max(0, x - med));
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i] * chroma[i];
  norm = Math.sqrt(norm) || 1;
  let best: ChordHit = { name: "", score: -1, tones: [], root: 0, q: "maj" };
  for (let r = 0; r < 12; r++) for (const [q, suf, iv, w] of CHORD_T) {
    let x = 0;
    for (const v of iv) x += chroma[(r + v) % 12];
    if (iv.length === 4) {
      // every one of the four notes must stand out (a weak root or 7th = it's really the triad inside: Bm, not Gmaj7)
      const t = iv.map((v) => chroma[(r + v) % 12]), mu = (t[0] + t[1] + t[2] + t[3]) / 4;
      let o = 0;
      for (let i = 0; i < 12; i++) if (!iv.some((v) => (r + v) % 12 === i)) o += chroma[i];
      o /= 8;
      if (Math.min(...t) - o < 0.5 * (mu - o)) continue;
    }
    let sc = (x / (Math.sqrt(iv.length) * norm)) * w;
    if (key) { const k = romanOf(key[0], key[1], r, q).kind; sc *= k === "chromatic" ? 0.93 : k === "borrowed" ? 0.97 : 1; }
    if (sc > best.score) best = { name: NOTES[r] + suf, score: sc, tones: iv.map((v) => (r + v) % 12), root: r, q };
  }
  return best;
}

const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
const TRI_MAJ = "MmmMMmd", TRI_MIN = "mdMmmMM"; // triad class on each degree
const FUNC_MAJ = ["tonic", "subdominant", "tonic", "subdominant", "dominant", "tonic", "dominant"];
const FUNC_MIN = ["tonic", "subdominant", "tonic", "subdominant", "dominant", "subdominant", "dominant"];
const NUMS = ["I", "II", "III", "IV", "V", "VI", "VII"];
export const qcls = (q: Quality): string => (q === "dim" || q === "m7b5" ? "d" : q === "min" || q === "m7" ? "m" : "M");
const diatonic = (minor: boolean, off: number, c: string): number => {
  const d = (minor ? MIN : MAJ).indexOf(off);
  return d >= 0 && (minor ? TRI_MIN : TRI_MAJ)[d] === c ? d : -1;
};
export type Roman = { roman: string; func: string; kind: string }; // kind: tonic | subdominant | dominant | secondary | borrowed | chromatic
/** roman numeral of a chord in a key (mode-relative: minor keys read i, ii°, III, iv, v, VI, VII) and its harmonic function */
export function romanOf(keyRoot: number, minor: boolean, root: number, q: Quality): Roman {
  const sc = minor ? MIN : MAJ, off = (((root - keyRoot) % 12) + 12) % 12, c = qcls(q);
  let deg = sc.indexOf(off), acc = "";
  if (deg < 0) {
    const up = sc.indexOf((off + 1) % 12);
    if (up >= 0) { deg = up; acc = "♭"; } else { deg = sc.indexOf((off + 11) % 12); acc = "♯"; }
  }
  const suf: Record<Quality, string> = { maj: "", min: "", "7": "7", maj7: "maj7", m7: "7", m7b5: "ø7", dim: "°", sus4: "sus4", sus2: "sus2", aug: "+" };
  const roman = acc + (c === "M" ? NUMS[deg] : NUMS[deg].toLowerCase()) + suf[q];
  let d = diatonic(minor, off, c);
  if (minor && d < 0 && off === 7 && c === "M") d = 4; // harmonic-minor V is still the dominant
  if (d >= 0) { const f = (minor ? FUNC_MIN : FUNC_MAJ)[d]; return { roman, func: f, kind: f }; }
  if (c === "M" && q !== "maj7" && q !== "aug") { // a major/dominant chord a 5th above a diatonic chord = V of that chord
    const td = sc.indexOf((off + 5) % 12);
    if (td > 0) {
      const tn = (minor ? TRI_MIN : TRI_MAJ)[td] === "M" ? NUMS[td] : NUMS[td].toLowerCase();
      return { roman, func: `V${q === "7" ? "7" : ""}/${tn}`, kind: "secondary" };
    }
  }
  if (diatonic(!minor, off, c) >= 0) return { roman, func: `borrowed from ${minor ? "major" : "minor"}`, kind: "borrowed" };
  return { roman, func: "chromatic", kind: "chromatic" };
}

export type Prog = { name: string; jp: string; pat: string; loop: boolean; approx?: boolean; span?: number; unnamed?: boolean };
// patterns in relative-major numerals, so a minor-key song matches the same way (i–VI–III–VII = vi–IV–I–V)
export const PROGRESSIONS: Prog[] = [
  { name: "Royal Road", jp: "王道進行", pat: "IV V iii vi", loop: true },
  { name: "Just the Two of Us", jp: "丸サ進行", pat: "IV III vi", loop: false },
  { name: "Komuro", jp: "小室進行", pat: "vi IV V I", loop: true },
  { name: "Canon", jp: "カノン進行", pat: "I V vi iii", loop: false },
  { name: "Axis (I–V–vi–IV)", jp: "", pat: "I V vi IV", loop: true },
  { name: "50s / doo-wop", jp: "", pat: "I vi IV V", loop: true },
  { name: "Andalusian cadence", jp: "", pat: "vi V IV III", loop: false },
  { name: "circle of fifths (vi–ii–V–I)", jp: "", pat: "vi ii V I", loop: true },
  { name: "I–vi–ii–V turnaround", jp: "", pat: "I vi ii V", loop: true },
  { name: "ii–V–I", jp: "ツーファイブ", pat: "ii V I", loop: false },
  { name: "minor plagal (borrowed iv)", jp: "", pat: "IV iv I", loop: false },
  { name: "IV–V–vi", jp: "王道進行の変形", pat: "IV V vi", loop: false },
  { name: "Aeolian loop (i–♭VII–♭VI)", jp: "", pat: "vi V IV", loop: true },
  { name: "Mixolydian (I–♭VII–IV)", jp: "", pat: "I ♭VII IV", loop: true },
  { name: "I–IV–V", jp: "", pat: "I IV V", loop: false },
];
/** roman numeral relative to a major tonic → [semitone offset, class M | m | d] */
export function parseRoman(r: string): [number, string] {
  const m = r.match(/^([♭b♯#]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|ø)?/);
  if (!m) return [-1, ""];
  const deg = NUMS.indexOf(m[2].toUpperCase()), acc = m[1] === "♭" || m[1] === "b" ? -1 : m[1] ? 1 : 0;
  return [(MAJ[deg] + acc + 12) % 12, m[3] ? "d" : m[2] === m[2].toUpperCase() ? "M" : "m"];
}
const PROG_TOK = PROGRESSIONS.map((p) => p.pat.split(" ").map(parseRoman));
type Tok = [number, string];
const TRIAD: Record<string, number[]> = { M: [0, 4, 7], m: [0, 3, 7], d: [0, 3, 6], s: [0, 7] }; // s = sus: no third heard
const tonesOf = (t: Tok): number[] => (TRIAD[t[1]] ?? []).map((v) => (t[0] + v) % 12);
// a sus chord (third missing, usually a held note over it) stands for either the major or the minor chord on its root
const eq = (a: Tok, b: Tok): boolean => a[0] === b[0] && (a[1] === b[1] || (a[1] === "s" && b[1] !== "d") || (b[1] === "s" && a[1] !== "d"));
// chroma's usual misreads share two of three notes with the real chord (C ↔ Am ↔ Em)
const near = (a: Tok, b: Tok): boolean => { const B = tonesOf(b); return tonesOf(a).filter((x) => B.includes(x)).length >= 2; };
/** mismatches of `seq` against pattern `pt` (null = unusable): exact tokens are free, a near chord costs 1, anything else 2 */
const cost = (seq: Tok[], pt: Tok[]): number => seq.reduce((c, t, j) => c + (eq(t, pt[j]) ? 0 : near(t, pt[j]) ? 1 : 2), 0);
/** the most specific named progression the latest chord changes form (loops match in any rotation).
 *  Exact matches win; otherwise one slip is forgiven on patterns of 3+ chords — a stray extra chord (passing chord, misread)
 *  — or, on 4-chord patterns, one chord read as its relative/neighbour (C for Am). Those come back with approx: true. */
export function matchProgression(tokens: Tok[]): Prog | null {
  let best: Prog | null = null, bestKey = -1; // key: length × 2 + exact
  const tryAt = (p: Prog, pt: Tok[], seq: Tok[]): number => { // 2 = exact, 1 = near, 0 = no
    const m = pt.length, rots = p.loop ? m : 1;
    let r = 0;
    for (let k = 0; k < rots; k++) {
      const rp = pt.map((_, j) => pt[(j + k) % m]), c = cost(seq, rp);
      if (c === 0) return 2;
      if (c === 1 && m >= 4) r = 1;
    }
    return r;
  };
  PROGRESSIONS.forEach((p, i) => {
    const pt = PROG_TOK[i], m = pt.length;
    if (tokens.length < m) return;
    // candidate windows: the last m chords (loops), or the last m / one back (one-shot cadences already played)
    const wins: Tok[][] = [tokens.slice(-m)];
    if (!p.loop && tokens.length > m) wins.push(tokens.slice(-m - 1, -1));
    let hit = 0, span = m;
    for (const w of wins) hit = Math.max(hit, tryAt(p, pt, w));
    // one extra chord inside the last m+1: drop each inner position and retry exactly
    if (hit < 2 && m >= 3 && tokens.length > m) {
      const w = tokens.slice(-m - 1);
      for (let d = 1; d < m && hit < 1; d++) if (tryAt(p, pt, w.filter((_, j) => j !== d)) === 2) { hit = 1; span = m + 1; }
    }
    if (!hit) return;
    const key = m * 2 + (hit === 2 ? 1 : 0);
    if (key > bestKey) { bestKey = key; best = hit === 2 ? p : { ...p, approx: true, span }; }
  });
  return best;
}

/** period (2–4) of a chord cycle the latest changes have gone round twice, or 0 */
export function findLoop(tokens: Tok[]): number {
  for (let per = 2; per <= 4; per++) {
    if (tokens.length < 2 * per) break;
    const t = tokens.slice(-2 * per);
    if (t.every((x, j) => j < per || eq(x, t[j - per])) && new Set(t.slice(0, per).map((x) => x.join())).size === per) return per;
  }
  return 0;
}

export const MODES: Record<string, number[]> = {
  "Ionian (major)": MAJ, Dorian: [0, 2, 3, 5, 7, 9, 10], Phrygian: [0, 1, 3, 5, 7, 8, 10], Lydian: [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10], "Aeolian (natural minor)": MIN, "harmonic minor": [0, 2, 3, 5, 7, 8, 11], "melodic minor": [0, 2, 3, 5, 7, 9, 11],
};
export type Mode = { name: string; char: string; charDeg: number[]; conf: number; scale: number[] };
/** which mode a track's pitch-class profile uses around its tonic, judged by the degrees that tell modes apart */
export function modeOf(prof: ArrayLike<number>, tonic: number, minorKey: boolean): Mode {
  const p = (i: number): number => prof[(tonic + i) % 12];
  const more = (a: number, b: number): number => (p(a) - p(b)) / (p(a) + p(b) + 1e-9); // −1…1: a used more than b
  const mk = (name: string, char: string, charDeg: number[], conf: number): Mode => ({ name, char, charDeg, conf, scale: MODES[name] });
  if (!minorKey) {
    const lyd = more(6, 5), mix = more(10, 11);
    if (lyd > 0.2 && lyd >= mix) return mk("Lydian", "raised 4th", [6], lyd);
    if (mix > 0.2) return mk("Mixolydian", "flat 7th", [10], mix);
    return mk("Ionian (major)", "", [], -Math.max(lyd, mix));
  }
  const dor = more(9, 8), hm = more(11, 10), phr = more(1, 2);
  if (phr > 0.2 && dor <= 0) return mk("Phrygian", "flat 2nd", [1], phr);
  if (dor > 0.2 && hm > 0.2) return mk("melodic minor", "raised 6th + 7th", [9, 11], Math.min(dor, hm));
  if (dor > 0.2) return mk("Dorian", "raised 6th", [9], dor);
  if (hm > 0.2) return mk("harmonic minor", "raised 7th", [11], hm);
  return mk("Aeolian (natural minor)", "", [], -Math.max(dor, hm, phr));
}

/** Euclidean rhythm E(k,n): k hits spread as evenly as possible over n steps (E(3,8) = tresillo) */
export function euclid(k: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (Math.floor((i * k) / n) !== Math.floor(((i - 1) * k) / n)) out.push(i);
  return out;
}
const jac = (a: number[], b: number[]): number => { const B = new Set(b); let i = 0; for (const x of a) if (B.has(x)) i++; return i / (a.length + b.length - i || 1); };
const rotJac = (a: number[], b: number[], n: number): number => { // shapes on a circle: the same pattern from any start
  let best = 0;
  for (let r = 0; r < n; r++) best = Math.max(best, jac(a, b.map((x) => (x + r) % n)));
  return best;
};
const SHAPES: [string, number[]][] = [ // rotation-free names on a 16-step bar
  ["double tresillo", [0, 3, 6, 8, 11, 14]], ["tresillo (3+3+2)", [0, 6, 12]], ["habanera", [0, 3, 4, 6, 8, 11, 12, 14]],
  ["son clave", [0, 3, 6, 10, 12]], ["rumba clave", [0, 3, 7, 10, 12]], ["bossa nova", [0, 3, 6, 10, 13]],
];
export type NeckNames = { names: string[]; euclid: string[]; groove: string };
/** name each layer's pattern (low/mid/high) and the groove they form; step 0 = the kick's strongest step.
 *  Drum layers carry stray onsets (ghost notes, fills, melody leaking into the mid band), so the kit names below
 *  ask for their defining hits plus at most a couple of extras rather than an exact set. */
export function nameNecklace(active: number[][], steps: number): NeckNames {
  const names = active.map((a, b) => {
    if (steps !== 16 || !a.length) return "";
    const has = (...k: number[]): boolean => k.every((x) => a.includes(x));
    const hasNo = (...k: number[]): boolean => !k.some((x) => a.includes(x));
    if (b === 0) {
      if (jac(a, [0, 4, 8, 12]) >= 0.75) return "four on the floor";
      if (has(0, 10) && hasNo(4, 8, 12) && a.length <= 4) return "breakbeat kick";
      if (has(0, 8) && hasNo(4, 12) && a.length <= 4) return "rock kick (1 & 3)";
    } else {
      if (has(4, 12) && !has(0, 8) && a.length <= 4) return "backbeat"; // one beat of kick bleed is fine, all four is not
      if (jac(a, [3, 6, 11, 14]) >= 0.75) return "dembow";
      if (has(8) && hasNo(0, 4, 12) && a.length <= 2) return "half-time snare";
    }
    if (a.length < 2) return "";
    for (const [nm, set] of SHAPES) if (rotJac(a, set, 16) >= 0.8) return nm;
    return "";
  });
  const eu = active.map((a) => {
    const k = a.length;
    if (k < 2 || k > steps / 2) return "";
    if (a.every((x) => x % 2 === 0) && rotJac(a.map((x) => x / 2), euclid(k, steps / 2), steps / 2) >= 0.99) return `E(${k},${steps / 2})`;
    if (rotJac(a, euclid(k, steps), steps) >= 0.99) return `E(${k},${steps})`;
    return "";
  });
  const up = (nm: string): boolean => names[1] === nm || names[2] === nm;
  const groove = names[0] === "four on the floor" && up("dembow") ? "dembow (reggaeton)"
    : names[0] === "four on the floor" && up("backbeat") ? "four on the floor + backbeat"
      : names[0] === "breakbeat kick" && up("backbeat") ? "breakbeat"
        : names[0] === "rock kick (1 & 3)" && up("backbeat") ? "rock / pop beat"
          : up("half-time snare") ? "half-time"
            : names.find((n) => n) || eu.find((e) => e) || "";
  return { names, euclid: eu, groove };
}
export type Neck = NeckNames & { steps: number; bands: number[][]; active: number[][]; sinceBar: number; barS: number };
export type ChordStep = { name: string; roman: string; func: string; kind: string; dur: number };

// ---------- Easy Effects transfer curve: dual-FFT between the pre-EE (A) and post-EE (B) streams ----------
export const XF_BANDS = 64;
const XF_RING = 1 << 17, XF_N = 4096, XF_HOP = 2048, GCC_W = 16384, GCC_N = 32768, GCC_MAX = 4096;
export class Transfer {
  a = new Float32Array(XF_RING); b = new Float32Array(XF_RING); aN = 0; bN = 0;
  coarse = NaN; lag = 0; haveLag = false; lastGcc = -Infinity; nextB = 0;
  fft = new FFT(XF_N); gcc = new FFT(GCC_N);
  gxx = new Float64Array(XF_BANDS); gyy = new Float64Array(XF_BANDS);
  gxr = new Float64Array(XF_BANDS); gxi = new Float64Array(XF_BANDS);
  bandOfBin = new Int16Array(XF_N / 2 + 1);
  constructor() {
    const df = RATE / XF_N;
    for (let k = 0; k <= XF_N / 2; k++) {
      const f = Math.max(k * df, FMIN);
      this.bandOfBin[k] = k === 0 || k * df > FMAX ? -1 : Math.min(XF_BANDS - 1, Math.floor((Math.log(f / FMIN) / LOG_SPAN) * XF_BANDS));
    }
  }
  pushA(f: Float32Array): void {
    for (let i = 0; i + 1 < f.length; i += 2) this.a[this.aN++ & (XF_RING - 1)] = (f[i] + f[i + 1]) / 2;
  }
  pushB(f: Float32Array): void {
    if (!Number.isFinite(this.coarse)) this.coarse = this.aN - (f.length >> 1); // B's first chunk ≈ A's latest chunk
    for (let i = 0; i + 1 < f.length; i += 2) this.b[this.bN++ & (XF_RING - 1)] = (f[i] + f[i + 1]) / 2;
  }
  // GCC-PHAT on the last GCC_W samples: B(t) ≈ A(t - lag)
  findLag(): void {
    const bEnd = Math.min(this.bN, this.aN - this.coarse) - GCC_MAX;
    if (bEnd < GCC_W) return;
    const aEnd = this.coarse + bEnd, re = this.gcc.re, im = this.gcc.im, m = XF_RING - 1;
    re.fill(0); im.fill(0);
    for (let i = 0; i < GCC_W; i++) { re[i] = this.a[(aEnd - GCC_W + i) & m]; im[i] = this.b[(bEnd - GCC_W + i) & m]; }
    this.gcc.transform();
    const n = GCC_N;
    const cr = new Float64Array(n), ci = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const nk = (n - k) & (n - 1);
      const xr = (re[k] + re[nk]) / 2, xi = (im[k] - im[nk]) / 2; // A
      const yr = (im[k] + im[nk]) / 2, yi = (re[nk] - re[k]) / 2; // B
      const pr = xr * yr + xi * yi, pi = xr * yi - xi * yr; // conj(A)·B
      const mag = Math.hypot(pr, pi) || 1;
      cr[k] = pr / mag; ci[k] = pi / mag;
    }
    this.gcc.inverse(cr, ci);
    let best = 0, bv = -Infinity;
    for (let t = -GCC_MAX; t <= GCC_MAX; t++) { const v = cr[(t + n) & (n - 1)]; if (v > bv) { bv = v; best = t; } }
    if (bv > 0.05) { this.lag = best; this.haveLag = true; }
  }
  update(): { h: Float32Array; coh: Float32Array; delayMs: number } | null {
    if (!Number.isFinite(this.coarse)) return null;
    if (this.bN - this.lastGcc >= RATE * 5 || !this.haveLag) { this.findLag(); this.lastGcc = this.bN; }
    if (!this.haveLag) return null;
    const m = XF_RING - 1, re = this.fft.re, im = this.fft.im, win = this.fft.win, alpha = ease(XF_HOP / RATE, 2);
    if (this.nextB < this.bN - XF_RING / 2) this.nextB = this.bN - XF_RING / 2;
    for (; this.nextB + XF_N <= this.bN; this.nextB += XF_HOP) {
      const bs = this.nextB, as = this.coarse + bs - this.lag;
      if (as + XF_N > this.aN || as < this.aN - XF_RING) continue;
      for (let i = 0; i < XF_N; i++) { re[i] = this.a[(as + i) & m] * win[i]; im[i] = this.b[(bs + i) & m] * win[i]; }
      this.fft.transform();
      const xx = new Float64Array(XF_BANDS), yy = new Float64Array(XF_BANDS), xyr = new Float64Array(XF_BANDS), xyi = new Float64Array(XF_BANDS);
      for (let k = 1; k <= XF_N / 2; k++) {
        const band = this.bandOfBin[k];
        if (band < 0) continue;
        const nk = (XF_N - k) & (XF_N - 1);
        const xr = (re[k] + re[nk]) / 2, xi = (im[k] - im[nk]) / 2, yr = (im[k] + im[nk]) / 2, yi = (re[nk] - re[k]) / 2;
        xx[band] += xr * xr + xi * xi; yy[band] += yr * yr + yi * yi;
        xyr[band] += xr * yr + xi * yi; xyi[band] += xr * yi - xi * yr;
      }
      for (let i = 0; i < XF_BANDS; i++) {
        this.gxx[i] += (xx[i] - this.gxx[i]) * alpha; this.gyy[i] += (yy[i] - this.gyy[i]) * alpha;
        this.gxr[i] += (xyr[i] - this.gxr[i]) * alpha; this.gxi[i] += (xyi[i] - this.gxi[i]) * alpha;
      }
    }
    const h = new Float32Array(XF_BANDS), coh = new Float32Array(XF_BANDS);
    for (let i = 0; i < XF_BANDS; i++) {
      const g = Math.hypot(this.gxr[i], this.gxi[i]);
      h[i] = this.gxx[i] > 1e-14 ? db(g / this.gxx[i]) : NaN;
      coh[i] = this.gxx[i] > 1e-14 && this.gyy[i] > 1e-14 ? (g * g) / (this.gxx[i] * this.gyy[i]) : 0;
    }
    return { h, coh, delayMs: (this.lag / RATE) * 1000 };
  }
}
