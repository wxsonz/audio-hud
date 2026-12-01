// The text helpers the ui_format golden reads, now from ui/format/index.ts.
// The golden test itself is unchanged; only the names it asks for are mapped.
import * as format from "../../ui/format/index.ts";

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
	/* 1. each old name, with the new function behind it */
	return {
		fmt: format.format_num,
		sgn: format.format_signed,
		pad: format.format_pad,
		esc: format.format_escape,
		hz: format.format_hz,
		mmss: format.format_mmss,
		short: format.format_key_short,
		ck: format.format_key_chord,
		plrWord: format.format_word_plr,
		tempoWord: format.format_word_tempo,
		brightWord: format.format_word_bright,
		textureWord: format.format_word_texture,
		widthWord: format.format_word_width,
	};
}
