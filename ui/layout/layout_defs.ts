// ui/layout: the table of the 13 modules, the default layouts and the width
// tables.

export type t_mod_meta =
{
	id: string;
	title: string;
	desc: string;
	square?: boolean;
};

export type t_layout_spec = { name: string; ids: string; nerd_ids: string };

export const MOD_META: readonly t_mod_meta[] = [
	{
		id: "spec", title: "spectrogram",
		desc: "multi-resolution FFT; hover for Hz / note / dB",
	},
	{
		id: "radar", title: "stereo radar",
		desc: "where each band sits: pan, phase, level", square: true,
	},
	{
		id: "loud", title: "loudness",
		desc: "LUFS M/S/I, LRA, true peak, PLR / PSR / DR",
	},
	{
		id: "rhythm", title: "rhythm",
		desc: "onset function, tempo votes, beat pulse",
	},
	{
		id: "neck", title: "rhythm necklace",
		desc: "one bar per layer on a circle; named patterns, "
			+ "Euclidean rhythms",
	},
	{
		id: "tone", title: "tone",
		desc: "long-term spectrum vs pink, tilt, centroid, bandwidth",
	},
	{ id: "bal", title: "balance", desc: "8 bands vs pink noise" },
	{
		id: "stereo", title: "stereo width",
		desc: "side share per band, mono bass",
	},
	{
		id: "harm", title: "harmony",
		desc: "circle of fifths: chroma, chord, key",
	},
	{
		id: "func", title: "chord functions",
		desc: "roman numerals, tonic / subdominant / dominant, named "
			+ "progressions",
	},
	{
		id: "scale", title: "scale · mode",
		desc: "scale degrees the track uses; Dorian, Mixolydian…",
	},
	{
		id: "track", title: "track radar",
		desc: "6 axes as percentiles of your play log",
	},
	{
		id: "chain", title: "chain",
		desc: "Easy Effects stack + measured curve, PipeWire",
	},
];

export const MODULE_IDS: readonly string[] = MOD_META.map((m) => m.id);

/* the four layouts: ids shown always, then ids shown in nerd mode only */
export const LAYOUT_SPECS: readonly t_layout_spec[] = [
	{
		name: "mix", ids: "spec radar loud rhythm tone bal stereo harm",
		nerd_ids: "track chain",
	},
	{ name: "theory", ids: "spec harm func scale neck rhythm", nerd_ids: "" },
	{
		name: "groove", ids: "spec radar rhythm neck loud stereo tone",
		nerd_ids: "",
	},
	{
		name: "everything",
		ids: "spec radar loud rhythm neck tone bal stereo harm func scale "
			+ "track chain",
		nerd_ids: "",
	},
];

/* base widths per mode (times your slot factor); 1 when an id is missing */
export const GLANCE_W: Record<string, number> =
	{ spec: 2.5, loud: 1.4, func: 1.3 };
export const NERD_W: Record<string, number> =
{
	spec: 1.3, loud: 1.7, rhythm: 1.25, tone: 1.05, bal: 0.85, stereo: 1,
	harm: 1.15, track: 1.35, chain: 1.15, func: 1.4, scale: 1.1, neck: 1,
};
export const FULL_W: Record<string, number> =
{
	spec: 1.3, loud: 1.5, rhythm: 1.1, tone: 1.15, bal: 1, stereo: 1,
	harm: 1.35, track: 1.35, chain: 1, func: 1.5, scale: 1.2, neck: 1.25,
};

/* lines a layout can have: index.html holds this many line elements */
export const LINES_MAX = 4;

/* The least a module takes along its line, css px: side by side the
 * tile's min-width, padding and border of ui/page/style.css (120 + 16 + 1),
 * top to bottom its min-height and border (48 + 1). When a line cannot
 * hold its modules at this size, ui/layout deals them into more lines. */
export const MOD_MIN_PX = 137;
export const MOD_MIN_VERT_PX = 49;
/* Side by side a module reads well from MOD_EASY_PX wide: with less each,
 * one more line is used while a line stays LINE_EASY_PX high or more. */
export const MOD_EASY_PX = 170;
export const LINE_EASY_PX = 180;

/* the square module (the radar) takes at most this share of its line */
export const SQUARE_MAX_SHARE = 0.5;

export const SLOT_W_MIN = 0.3;
export const SLOT_W_MAX = 4;
