// The text helpers the ui_format golden reads. When ui/format is built, only
// this file changes (import from ui/format/index.ts); the golden must not.
import { load_hud_names } from "./hud_cut.ts";

export type t_ui_format =
{
	fmt: (v: number, d?: number) => string;
	sgn: (v: number, d?: number) => string;
	pad: (s: string, n: number) => string;
	esc: (s: string) => string;
	hz: (f: number) => string;
	mmss: (s: number) => string;
	short: (k: string) => string;
	ck: (k: string) => string;
	plrWord: (v: number) => string;
	tempoWord: (v: number) => string;
	brightWord: (v: number) => string;
	textureWord: (v: number) => string;
	widthWord: (v: number) => string;
};

export function subject_ui_format(): t_ui_format
{
	const names = [
		"fmt", "sgn", "pad", "esc", "hz", "mmss", "short", "ck", "word",
		"plrWord", "tempoWord", "brightWord", "textureWord", "widthWord",
	];
	const returns = names.filter((n) => n !== "word");

	return load_hud_names(names, returns, {}) as unknown as t_ui_format;
}
