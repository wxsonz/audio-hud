// Tests of ui/format, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/format/index.ts";
import { NB } from "../../../shared/index.ts";
import type { t_tempo_view } from "../../../shared/index.ts";
import { golden_read } from "../../golden/golden.ts";

// the inputs of tests/golden/ui_format.test.ts and ui_words.test.ts
const NUMBERS = [
	NaN, Infinity, -Infinity, -300, -200.5, -70, -23, -0.04, 0, 0.004, 0.5,
	1, 3.14159, 9.99, 10, 59.5, 61, 125.5, 999, 1000, 1234.5, 9999, 10000,
	16543.2, 123456,
];

const SWEEP = [
	-1, 0, 0.01, 0.02, 0.04, 0.08, 0.15, 0.2, 0.3, 0.5, 0.7, 4, 7.9, 8, 10,
	11, 14.9, 15, 20, 89, 90, 114, 115, 129, 130, 144, 145, 164, 165, 184,
	185, 214, 215, 300, 699, 700, 1399, 1400, 2799, 2800, 4499, 4500, 9000,
];

function make_tempo(locked: number, vote: number): t_tempo_view
{
	const votes = new Float32Array(NB);

	votes[locked * 2 - 60] = vote;
	return {
		votes,
		locked,
		raw: locked,
		conf: 1,
		challenger: 0,
		challengeN: 0,
		period: 60 / locked,
		sinceBeat: 0,
	};
}

test("B1 Every formatter returns the old answer for the golden inputs", () =>
{
	const got = {
		fmt: NUMBERS.map((v) => folder.format_num(v)),
		fmt_0: NUMBERS.map((v) => folder.format_num(v, 0)),
		fmt_3: NUMBERS.map((v) => folder.format_num(v, 3)),
		sgn: NUMBERS.map((v) => folder.format_signed(v)),
		sgn_0: NUMBERS.map((v) => folder.format_signed(v, 0)),
		hz: NUMBERS.map((v) => folder.format_hz(v)),
		mmss: NUMBERS.map((v) => folder.format_mmss(v)),
		pad: ["", "a", "abc", "abcdef"].map((s) => folder.format_pad(s, 4)),
		esc: ["", "a&b", "<i>\"x\"</i>", "plain", "&amp;"]
			.map((s) => folder.format_escape(s)),
		short: ["C major", "F# minor", "none"]
			.map((k) => folder.format_key_short(k)),
		ck: ["C major", "F# minor", "none"]
			.map((k) => folder.format_key_chord(k)),
	};

	assert.deepEqual(got, golden_read("ui_format"));
});

test("B2 Every word returns the old answer at and around each threshold", () =>
{
	const got = {
		sweep: SWEEP,
		plr: SWEEP.map((v) => folder.format_word_plr(v)),
		tempo: SWEEP.map((v) => folder.format_word_tempo(v)),
		bright: SWEEP.map((v) => folder.format_word_bright(v)),
		texture: SWEEP.map((v) => folder.format_word_texture(v)),
		width: SWEEP.map((v) => folder.format_word_width(v)),
	};

	assert.deepEqual(got, golden_read("ui_words"));
});

test("B3 Not finite (or below -200 in format_num) gives the dash", () =>
{
	const dash = "–";

	for (const v of [NaN, Infinity, -Infinity])
	{
		assert.equal(folder.format_num(v), dash);
		assert.equal(folder.format_signed(v), dash);
		assert.equal(folder.format_hz(v), dash);
		assert.equal(folder.format_mmss(v), dash);
	}
	assert.equal(folder.format_num(-200), dash);
	assert.equal(folder.format_num(-200.5), dash);
	assert.equal(folder.format_num(-199.9), "-199.9");
});

test("B4 format_escape makes & < > \" numeric, leaves the rest", () =>
{
	assert.equal(
		folder.format_escape("a & <b> \"c\" 'd'"),
		"a &#38; &#60;b&#62; &#34;c&#34; 'd'");
	assert.equal(folder.format_escape("plain text"), "plain text");
});

test("B5 format_feels_2x is NaN when unlocked or past BPM_MAX", () =>
{
	assert.ok(Number.isNaN(folder.format_feels_2x(null)));
	assert.ok(Number.isNaN(folder.format_feels_2x(make_tempo(NaN, 1))));
	assert.equal(folder.format_feels_2x(make_tempo(130, 0.9)), 260);
	assert.ok(Number.isNaN(folder.format_feels_2x(make_tempo(131, 0.9))));
	assert.ok(Number.isNaN(folder.format_feels_2x(make_tempo(130, 0.5))));
});

test("B6 format_parts splits at · and +, and a bracket at the end", () =>
{
	assert.deepEqual(folder.format_parts("C major · 120 BPM"),
		["C major", "120 BPM"]);
	assert.deepEqual(folder.format_parts("I + V"), ["I", "V"]);
	assert.deepEqual(folder.format_parts("B Aeolian (natural minor)"),
		["B Aeolian", "natural minor"]);
	assert.deepEqual(folder.format_parts("a (b) c"), ["a (b) c"],
		"a bracket in the middle stays");
	assert.deepEqual(folder.format_parts("x · y (z) + w"),
		["x", "y", "z", "w"]);
	assert.deepEqual(folder.format_parts(""), []);
});
