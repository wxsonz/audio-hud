// ui/format: numbers, escaping and keys as text. Contract: CONTRACT.md.

/* "–" stands for a missing or unusable value */
const MISSING = "–";

export function format_num(v: number, d = 1): string
{
	if (!Number.isFinite(v) || v <= -200)
		return MISSING;
	return v.toFixed(d);
}

export function format_signed(v: number, d = 1): string
{
	if (!Number.isFinite(v))
		return MISSING;
	const sign = v >= 0 ? "+" : "";

	return `${sign}${v.toFixed(d)}`;
}

export function format_pad(s: string, n: number): string
{
	return s.padStart(n);
}

/* The parts of a header word, the most important first: split at " · "
 * and " + ", and a bracket at the end is a part of its own ("B Aeolian
 * (natural minor)" is "B Aeolian" and "natural minor"). */
export function format_parts(text: string): string[]
{
	return text.split(/ [·+] /).flatMap((piece) =>
	{
		const m = /^(.+) \((.+)\)$/.exec(piece);

		return m ? [m[1], m[2]] : [piece];
	}).filter((piece) => piece !== "");
}

/* numeric entities, so text is safe inside the HTML of a tile */
export function format_escape(s: string): string
{
	/* \x22 is the double quote: a literal one confuses the style check */
	return s.replace(/[&<>\x22]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/* 1 000 and up as kHz, with fewer decimals as the number grows */
export function format_hz(f: number): string
{
	if (!Number.isFinite(f))
		return MISSING;
	if (f < 1000)
		return f.toFixed(0);
	const digits = f >= 10000 ? 1 : 2;

	return `${(f / 1000).toFixed(digits)}k`;
}

/* seconds as m:ss */
export function format_mmss(s: number): string
{
	if (!Number.isFinite(s))
		return MISSING;
	const minutes = Math.floor(s / 60);
	const seconds = String(Math.floor(s % 60)).padStart(2, "0");

	return `${minutes}:${seconds}`;
}

/* "C major" to "C maj" */
export function format_key_short(k: string): string
{
	return k.replace(" major", " maj").replace(" minor", " min");
}

/* chord style: "C major" to "C", "F# minor" to "F#m" */
export function format_key_chord(k: string): string
{
	return k.replace(" major", "").replace(" minor", "m");
}
