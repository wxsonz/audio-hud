// What the analysis engine publishes: the shapes behind `stats`, `lane`,
// `tempo` messages and the theory answers. Field meanings: FIELDS.md.
// Property names keep their historical spelling: they are also the keys of the
// play log files (decision 004).

export type t_quality =
	"maj" | "min" | "7" | "maj7" | "m7" | "m7b5" | "dim" | "sus4" | "sus2"
	| "aug";

export type t_chord_hit =
{
	name: string;
	score: number;
	tones: number[];
	root: number;
	q: t_quality;
};

/* kind: tonic | subdominant | dominant | secondary | borrowed | chromatic */
export type t_roman = { roman: string; func: string; kind: string };

export type t_prog =
{
	name: string;
	jp: string;
	pat: string;
	loop: boolean;
	approx?: boolean;
	span?: number;
	unnamed?: boolean;
};

export type t_mode =
{
	name: string;
	char: string;
	charDeg: number[];
	conf: number;
	scale: number[];
};

export type t_neck_names =
{
	names: string[];
	euclid: string[];
	groove: string;
};

export type t_neck = t_neck_names &
{
	steps: number;
	bands: number[][];
	active: number[][];
	sinceBar: number;
	barS: number;
};

export type t_chord_step =
{
	name: string;
	roman: string;
	func: string;
	kind: string;
	dur: number;
};

/* one 100 ms point of the track lane */
export type t_lane =
{
	m: number;
	s: number;
	p: number;
	lo: number;
	mid: number;
	hi: number;
};

export type t_tempo_view =
{
	votes: Float32Array;
	locked: number;
	raw: number;
	conf: number;
	challenger: number;
	challengeN: number;
	period: number;
	sinceBeat: number;
};

/* new spectrogram columns, ROWS values each */
export type t_cols =
{
	n: number;
	/* hop index of the first column: a jump means silent hops were skipped */
	first_hop: number;
	db: Float32Array;
	dx: Int8Array;
	dy: Int8Array;
};

export type t_radar = { x: Float32Array; y: Float32Array; lev: Float32Array };

export type t_stats =
{
	t: number; heard: boolean; level: number; gain: number;
	M: number; S: number; I: number; LRA: number; lraLo: number; lraHi: number;
	Mmax: number; Smax: number;
	TP: number; TPmax: number; SPK: number; SPKmax: number; PLR: number;
	PSR: number; DR: number; crest: number;
	overs: number; clips: number; hits: number;
	side: number; corr: number; monoLoss: number; lr: number; lowSide: number;
	widthBands: number[];
	centroid: number; rolloff: number; flatness: number; slope: number;
	cutoff: number; steep: boolean; bal: number[];
	bpm: number; bpmRaw: number; bpmConf: number; challenger: number;
	challengeN: number; stability: number;
	swing: number; meter: number; onsetRate: number; onsetPeak: number;
	chroma: number[]; chord: string; chordScore: number; chordTones: number[];
	chords: string[];
	key: string; keyScore: number; keyRoot: number; keyMinor: boolean;
	camelot: string; relKey: string;
	keyTop: [string, number][]; tune: number; a4: number; bass: string;
	bassHz: number;
	chordRoot: number; chordQ: string; roman: string; func: string;
	kind: string;
	timeline: t_chord_step[];
	prog: (t_prog & { romans: string }) | null;
	mode: t_mode | null;
	prof: number[];
	neck: t_neck | null;
};
