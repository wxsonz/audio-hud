// Tables the analysis and the screen both read (FLOW-4: rows, not branches).
// Moved unchanged from dsp.ts lines 17-29 and 179-184.
import { BPM_MIN, NB } from "./audio_constants.ts";

export const NOTES: readonly string[] = [
	"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

/* tonal balance vs pink: name, lo Hz, hi Hz, word when hot, word when cold */
export type t_bal_band = [string, number, number, string, string];

export const BAL: readonly t_bal_band[] = [
	["sub", 20, 60, "boomy sub", "no sub"],
	["bass", 60, 250, "boomy", "thin"],
	["mud", 250, 500, "muddy", "scooped"],
	["box", 500, 1000, "boxy", "hollow"],
	["honk", 1000, 2000, "honky", "recessed"],
	["pres", 2000, 5000, "harsh", "distant"],
	["sib", 5000, 10000, "sibilant", "dull"],
	["air", 10000, 20000, "airy/hissy", "closed"],
];

/* stereo width bands: name, lo Hz, hi Hz */
export type t_width_band = [string, number, number];

export const WIDTH_BANDS: readonly t_width_band[] = [
	["sub", 20, 120], ["low", 120, 500], ["mid", 500, 4000],
	["high", 4000, 20000],
];

/* tempo prior: a gentle preference for 140-ish and for tempos producers use */
const COMMON_TEMPOS = new Set([
	100, 110, 120, 124, 125, 126, 128, 130, 132, 135, 138, 140, 145, 150, 155,
	160, 165, 170, 172, 174, 175, 180, 185, 190, 195, 200, 210, 220, 230, 240,
	250,
]);

export const PRIOR: Readonly<Float64Array> = Float64Array.from(
	{ length: NB }, (_, i) =>
	{
		const bpm = BPM_MIN + i;
		const bump = COMMON_TEMPOS.has(bpm) ? 1.12 : 1;

		return Math.exp(-0.5 * (Math.log2(bpm / 140) / 0.9) ** 2) * bump;
	});
