// dsp/theory: names for notes and keys. A frequency becomes a note name
// with its cents off, and a key becomes its Camelot wheel code.
// Moved from dsp.ts lines 47-55.
import { NOTES } from "../../shared/index.ts";

/* note name with octave (A4 = 440 Hz) and the deviation in cents */
export function theory_note_of(f: number, a4 = 440): [string, number]
{
	const m = 69 + 12 * Math.log2(f / a4);
	const n = Math.round(m);
	const name = NOTES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);

	return [name, Math.round((m - n) * 100)];
}

/* Camelot wheel code: C major = 8B, A minor = 8A */
export function theory_camelot(root: number, minor: boolean): string
{
	const maj = minor ? (root + 3) % 12 : root;
	const hour = (((7 * maj) % 12) + 7) % 12 + 1;

	return `${hour}${minor ? "A" : "B"}`;
}
