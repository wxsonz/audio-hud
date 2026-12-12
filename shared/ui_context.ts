// Read-only views the ui folders give each other (FLOW-1: the owner writes,
// everyone else reads through these). DOM-typed, so only ui/ and its tests
// import this file; node and worker configs leave it out.
import type { t_radar, t_stats, t_tempo_view } from "./analysis.ts";
import type { t_chain, t_chain_app, t_now } from "./sse_events.ts";
import type { t_sources } from "./layout_json.ts";
import type { t_library_reply, t_track_summary } from "./track_log.ts";
import type { t_dsp_load } from "./worker_messages.ts";

export type t_tone_display =
{
	slope: number;
	centroid: number;
	rolloff: number;
	cutoff: number;
	side: number;
};

export type t_loudness_history =
{
	m: Float64Array;
	s: Float64Array;
	p: Float64Array;
	count: number;
};

export type t_ee_curve =
{
	h: Float32Array;
	coh: Float32Array;
	delayMs: number;
};

export type t_stream_state =
{
	track: string;
	heard: string;
	tap: string;
	sink: string;
	desc: string;
};

/* owner: ui/feed. Everything the worker sent, plus eased copies for drawing. */
export type t_feed_view =
{
	stats: () => t_stats | null;
	dsp_load: () => t_dsp_load;
	tempo: () => t_tempo_view | null;
	/* performance.now() ms of the last beat, with the offset; NaN = none */
	beat_wall_ms: () => number;
	/* performance.now() ms the bar started, and its length in ms */
	bar_wall_ms: () => number;
	bar_ms: () => number;
	radar: () => t_radar;
	/* eased copies: they move toward the real arrays on every glide step */
	radar_display: () => t_radar;
	long_term_db: () => Float32Array;
	long_term_display: () => Float32Array;
	balance_display: () => Float64Array;
	tone_display: () => t_tone_display;
	/* onset-function ring: the newest value is at (count - 1) % length */
	odf: () => { values: Float32Array; count: number };
	/* loudness history, 100 ms a step: newest at (count - 1) % length */
	loudness_history: () => t_loudness_history;
	ee_curve: () => t_ee_curve | null;
	stream_status: () => t_stream_state;
};

/* owner: ui/nowplaying. The player, the audio chain and the capture source. */
export type t_player_view =
{
	now: () => t_now;
	chain: () => t_chain | null;
	/* seconds, advanced while Playing; NaN = unknown */
	track_pos_s: () => number;
	is_playing: () => boolean;
	/* Easy Effects has an active stack: the CHAIN tile may show */
	ee_active: () => boolean;
	/* volume compensation sent to the worker, dB */
	gain_db: () => number;
	/* track | heard */
	tap: () => string;
	sources: () => t_sources;
	/* other playing apps mixed into what we measure, besides Spotify */
	mixed_others: () => string[];
	apps: () => t_chain_app[];
};

/* owner: ui/playlog. The per-track means, the library and the last play. */
export type t_library_view =
{
	library: () => t_library_reply;
	track_info: () => { plays: number; last: t_track_summary | null };
	/* mean over the sound this track made so far; NaN = none */
	mean: (key: string) => number;
	/* 0..1 rank of v among the library field; NaN when fewer than 5 tracks */
	percentile: (field: string, v: number) => number;
	/* the library's median per balance band, or null */
	balance_medians: () => number[] | null;
};

/* owner: ui/theme. Colours as roles of the current theme. */
export type t_theme_view =
{
	roles: () => Record<string, string>;
	ok: () => string;
	warn: () => string;
	bad: () => string;
	/* "#rrggbb" and alpha 0..1 to "rgba(r,g,b,a)" */
	rgba: (hex: string, alpha: number) => string;
	/* [r, g, b] 0..255 of a role: bg, lo (lows), mid, hi (highs) */
	rgb: (name: "bg" | "lo" | "mid" | "hi") => readonly number[];
	/* colour of a direction (x balance, y phase); shared array, read at once */
	dir_rgb: (x: number, y: number) => Float64Array;
	/* 0 lows (red) .. 0.5 mids (yellow) .. 1 highs (cyan); same sharing */
	freq_rgb: (t: number) => Float64Array;
	/* one css colour per radar band */
	band_colors: () => string[];
	/* the heatmap: 256 steps of r, g, b */
	lut: () => Uint8ClampedArray;
	palette_name: () => string;
};

/* a label on a darkened chip, drawn at (x, y) */
export type t_tag =
{
	txt: string;
	x: number;
	y: number;
	col: string;
	align: CanvasTextAlign;
};

/* owner: ui/surface. Device pixels. */
export type t_surface_view =
{
	dpr: () => number;
	/* a canvas font string at `px` css pixels */
	font: (px: number) => string;
	/* size the bitmap to its css box in device pixels; true if it changed */
	fit: (canvas: HTMLCanvasElement) => boolean;
	tag: (ctx: CanvasRenderingContext2D, label: t_tag) => void;
	/* the 100 Hz, 1 kHz, 10 kHz ticks of the tone and stereo plots */
	freq_ticks: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
	/* x of a frequency on a log axis w wide, FMIN at the left */
	freq_x: (f: number, w: number) => number;
	/* y of a frequency on a log axis h high, FMIN at the bottom */
	log_row: (f: number, h: number) => number;
};

/* owner: ui/view. The user's view choices. */
export type t_view_view =
{
	/* 0 visuals, 1 numbers, 2 numbers + visuals */
	nerd_level: () => 0 | 1 | 2;
	/* 0 glance, 1 numbers, 2 wide */
	depth: (id: string) => number;
	paused: () => boolean;
	/* spectrogram: pink-flat rows (true) or per-Hz density (false) */
	tilt: () => boolean;
	/* spectrogram gain, dB */
	spec_gain_db: () => number;
	/* visual beat offset, ms */
	offset_ms: () => number;
	/* frames drawn in the last second */
	fps: () => number;
	/* the radar module also shows the left-right map (saved; off at first) */
	radar_map: () => boolean;
};

/* what ui/page gives a tile folder per tile id */
export type t_tile_deps =
{
	id: string;
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	feed: t_feed_view;
	player: t_player_view;
	library: t_library_view;
	view: t_view_view;
	/* true when this tile's picture carries its numbers (nerd stack or side) */
	carries_values: (id: string) => boolean;
};
