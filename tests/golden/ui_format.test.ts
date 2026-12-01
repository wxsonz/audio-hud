// PROOF-3: the pure helpers of the old hud.ts that ui/format takes over,
// as they answer today.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { subject_ui_format } from "./subject_ui_format.ts";

const ui = subject_ui_format();

const numbers = [
	NaN, Infinity, -Infinity, -300, -200.5, -70, -23, -0.04, 0, 0.004, 0.5,
	1, 3.14159, 9.99, 10, 59.5, 61, 125.5, 999, 1000, 1234.5, 9999, 10000,
	16543.2, 123456,
];


test("pinned number formatting: fmt, sgn, hz, mmss, pad", () =>
{
	golden_check("ui_format", {
		fmt: numbers.map((v) => ui.fmt(v)),
		fmt_0: numbers.map((v) => ui.fmt(v, 0)),
		fmt_3: numbers.map((v) => ui.fmt(v, 3)),
		sgn: numbers.map((v) => ui.sgn(v)),
		sgn_0: numbers.map((v) => ui.sgn(v, 0)),
		hz: numbers.map((v) => ui.hz(v)),
		mmss: numbers.map((v) => ui.mmss(v)),
		pad: ["", "a", "abc", "abcdef"].map((s) => ui.pad(s, 4)),
		esc: ["", "a&b", "<i>\"x\"</i>", "plain", "&amp;"]
			.map((s) => ui.esc(s)),
		short: ["C major", "F# minor", "none"].map((k) => ui.short(k)),
		ck: ["C major", "F# minor", "none"].map((k) => ui.ck(k)),
	});
});


test("pinned vocabulary: words for numbers", () =>
{
	const sweep = [
		-1, 0, 0.01, 0.02, 0.04, 0.08, 0.15, 0.2, 0.3, 0.5, 0.7, 4, 7.9, 8, 10,
		11, 14.9, 15, 20, 89, 90, 114, 115, 129, 130, 144, 145, 164, 165, 184,
		185, 214, 215, 300, 699, 700, 1399, 1400, 2799, 2800, 4499, 4500, 9000,
	];

	golden_check("ui_words", {
		sweep,
		plr: sweep.map((v) => ui.plrWord(v)),
		tempo: sweep.map((v) => ui.tempoWord(v)),
		bright: sweep.map((v) => ui.brightWord(v)),
		texture: sweep.map((v) => ui.textureWord(v)),
		width: sweep.map((v) => ui.widthWord(v)),
	});
});

