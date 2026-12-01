// The theory helpers the theory goldens read. When dsp/theory is built, only
// this file changes (point it at dsp/theory/index.ts); the goldens must not.
export
{
	noteOf, camelot, bestChord, romanOf, matchProgression, findLoop,
	parseRoman, modeOf, euclid, nameNecklace, PROGRESSIONS, MODES,
} from "../../dsp.ts";
