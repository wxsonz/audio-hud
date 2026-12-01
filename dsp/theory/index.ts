// dsp/theory: names for notes, keys, chords, progressions, modes and rhythm
// patterns. Contract: CONTRACT.md.
export { theory_note_of, theory_camelot } from "./theory_names.ts";
export {
	theory_best_chord, theory_roman_of, theory_triad_class,
} from "./theory_chords.ts";
export {
	PROGRESSIONS, theory_parse_roman, theory_match_progression,
	theory_find_loop,
} from "./theory_progressions.ts";
export type { t_token } from "./theory_progressions.ts";
export { MODES, theory_mode_of } from "./theory_modes.ts";
export { theory_euclid } from "./theory_rhythm.ts";
export { theory_name_groove } from "./theory_groove.ts";
export type { t_name_result, t_name_state } from "./theory_groove.ts";
