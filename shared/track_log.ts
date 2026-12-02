// The play log: one file per finished play (the truth), a SQLite index over
// them (rebuildable). Decision 005. Field meanings: FIELDS.md.
// Key names are the ones the old tracks.db summaries already use.

export type t_lane_json =
{
	/* seconds per entry */
	res: number;
	/* dB per entry, null = not heard */
	m: (number | null)[];
	lo: (number | null)[];
	mid: (number | null)[];
	hi: (number | null)[];
};

export type t_track_summary =
{
	trackid: string;
	title?: string;
	artist?: string;
	album?: string;
	length?: number;
	/* ms since the epoch when the play started */
	played_at?: number;
	/* seconds actually heard */
	listened?: number;
	I?: number; LRA?: number; TP?: number; SPK?: number; Mmax?: number;
	Smax?: number; PLR?: number; PSR?: number; DR?: number; crest?: number;
	bpm?: number; bpmConf?: number; swing?: number; onsetRate?: number;
	onsetPeak?: number;
	key?: string; camelot?: string; keyR?: number; tune?: number;
	centroid?: number; flatness?: number; slope?: number; cutoff?: number;
	side?: number; corr?: number; lowSide?: number; low?: number;
	bal0?: number; bal1?: number; bal2?: number; bal3?: number;
	bal4?: number; bal5?: number; bal6?: number; bal7?: number;
	tap?: string;
	volComp?: number;
};

/* body of POST /log, and the content of one plays/<name>.json file */
export type t_play_record =
{
	summary: t_track_summary;
	lane: t_lane_json | null;
};

/* GET /track?id= : the most recent play of that track */
export type t_track_reply =
{
	plays: number;
	last: t_track_summary | null;
	lane: t_lane_json | null;
};

/* GET /library[?tap=]: per field, the value of each track's latest play,
 * sorted; with a tap, only plays measured on it, and the tap echoed */
export type t_library_reply =
{
	n: number;
	fields: Record<string, number[]>;
	tap?: string;
};

/* the summary fields /library collects (FLOW-4: a table, not code) */
export const LIBRARY_FIELDS: readonly string[] = [
	"I", "LRA", "TP", "PLR", "PSR", "DR", "bpm", "centroid", "slope", "side",
	"onsetRate", "low",
	"bal0", "bal1", "bal2", "bal3", "bal4", "bal5", "bal6", "bal7",
];
