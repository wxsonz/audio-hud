// Tests of ui/tile_harmony, one per behaviour of its CONTRACT.md (PROOF-2).
// The expected strings were read off the old hud.ts functions on the stats of
// the golden chord-progression run (last checkpoint).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	DEG, FUNC_NOTE, MODE_NOTE, PROG_APPROX, PROG_NOTE, tile_harmony_create,
} from "../../../ui/tile_harmony/index.ts";
import type { t_stats, t_tile } from "../../../shared/index.ts";
import { NOTES } from "../../../shared/index.ts";
import type { t_tile_deps } from "../../../shared/ui_context.ts";
import { golden_read, golden_sha_text } from "../../golden/golden.ts";
import {
	fake_feed, fake_surface, fake_tile_deps,
} from "../../support/ui_fakes.ts";
import type { t_fake_deps } from "../../support/ui_fakes.ts";

type t_run = { checkpoints: { stats: t_stats }[] };

/* the stats of the last checkpoint: G major, I, an approx Komuro, 8 chords */
function golden_stats(): t_stats
{
	const run = golden_read("engine_chord_progression") as t_run;

	return run.checkpoints[run.checkpoints.length - 1].stats;
}

/* the three tiles on a fake canvas of 200 x 100 device px, dpr 1 */
type t_rig =
{
	harm: t_tile;
	func: t_tile;
	scale: t_tile;
	logs: Record<string, string[]>;
	deps: Record<string, t_fake_deps>;
};

function rig(s: t_stats | null, playing = false): t_rig
{
	/* 1. the deps of each tile, the feed answering with `s` */
	const deps: Record<string, t_fake_deps> = {};
	const over: Partial<t_tile_deps> = {
		feed: { ...fake_feed(), stats: () => s },
	};
	const tiles = tile_harmony_create((id) =>
	{
		deps[id] = fake_tile_deps(id, over);
		deps[id].player.is_playing = () => playing;
		return deps[id];
	});
	const logs: Record<string, string[]> = {};

	/* 2. each tile's drawing log by id */
	for (const id of Object.keys(deps))
		logs[id] = deps[id].log;
	return { harm: tiles[0], func: tiles[1], scale: tiles[2], logs, deps };
}

/* "p|html" per cell, to compare a face in one line each */
function face(t: t_tile, s: t_stats): string[]
{
	return t.cells(s).map((c) => `${c.p}|${c.h}`);
}

/* a copy of the stats with the fields replaced */
function with_stats(s: t_stats, over: Partial<t_stats>): t_stats
{
	return { ...s, ...over };
}

const MIXOLYDIAN = {
	name: "Mixolydian", char: "♭7", charDeg: [10], conf: 1,
	scale: [0, 2, 4, 5, 7, 9, 10],
};

test(
	"B1 Harmony draws 12 wedges in circle-of-fifths order, filled by " +
	"chroma, chord tones outlined, the key root dotted (fg: red is for " +
	"problems), the chord name in the middle when the score is above 0.6",
	() =>
{
	const s = golden_stats();
	const r = rig(s);

	r.harm.draw(0, 0.016);
	const log = r.logs.harm;

	/* 1. 12 wedges, each an outer and an inner arc, then the dot (1 arc) */
	const arcs = log.filter((l) => l.startsWith("arc("));

	assert.equal(arcs.length, 12 * 2 + 1);

	/* 2. the note names in circle-of-fifths order (the middle name last) */
	const texts = log.filter((l) => l.startsWith("fillText("));

	assert.deepEqual(texts.slice(0, 12).map((l) => l.split(", ")[0]), [
		"fillText(C", "fillText(G", "fillText(D", "fillText(A",
		"fillText(E", "fillText(B", "fillText(F#", "fillText(C#",
		"fillText(G#", "fillText(D#", "fillText(A#", "fillText(F",
	]);

	/* 3. filled by chroma: C is 0.0135 loud (barely), G 0.8137 (lit) */
	const fills = log.filter((l) => l.startsWith("fillStyle = rgba(#ffb23c"))
		.map((l) => Number(l.slice(l.indexOf(",") + 1, -1)));

	assert.ok(fills[0] > 0 && fills[0] < 0.02);
	assert.ok(fills[1] > 0.8);

	/* 4. chord tones G, B, D outlined in fg */
	const outlines = log.filter((l) => l === "strokeStyle = #ffffff");

	assert.equal(outlines.length, 3);

	/* 5. the key root G dotted in fg, radius 2.5 */
	const dots = arcs.filter((l) => l.split(", ")[2] === "2.5");

	assert.equal(dots.length, 1);

	/* 6. the chord name in the middle of the 200 x 100 canvas */
	assert.equal(texts[12], "fillText(G, 100, 50)");

	/* 7. below the score the middle shows a dash and nothing is outlined */
	const low = rig(with_stats(s, { chordScore: 0.5, keyScore: 0.4 }));

	low.harm.draw(0, 0.016);
	assert.equal(
		low.logs.harm.filter((l) => l.startsWith("fillText(")).pop(),
		"fillText(–, 100, 50)");
	assert.equal(
		low.logs.harm.filter((l) => l === "strokeStyle = #ffffff").length, 0);
	assert.equal(
		low.logs.harm.filter((l) => l.startsWith("arc(")).length, 24);
});

test(
	"B2 Functions draws the live chord, the last 8 held chords as a strip " +
	"of roman numerals coloured by function (tonic cyan, subdominant " +
	"yellow, dominant, secondary, borrowed, chromatic), and the line under " +
	"it (B10); the live chord grows with time while playing",
	() =>
{
	const s = golden_stats();
	const r = rig(s);

	r.func.draw(0, 0.016);
	const log = r.logs.func;

	/* 1. the live chord: numeral, chord and function */
	const texts = log.filter((l) => l.startsWith("fillText("));

	assert.equal(texts[0].split(", ")[0], "fillText(I");
	assert.equal(texts[1].split(", ")[0], "fillText(G");
	assert.equal(texts[2].split(", ")[0], "fillText(tonic");

	/* 2. the strip: 8 chords; the newest, still growing, is too narrow for
		its numeral */
	assert.deepEqual(
		texts.slice(3, 10).map((l) => l.split(", ")[0].slice(9)),
		["V", "I", "IV", "V", "I", "IV", "V"]);
	const tints = log.filter((l) => l.startsWith("fillStyle = rgba(#"));

	assert.equal(tints.length, 8);
	assert.equal(tints[0], "fillStyle = rgba(#ff8800,0.2)");
	assert.equal(tints[2], "fillStyle = rgba(#ffff00,0.2)");
	assert.equal(tints[7], "fillStyle = rgba(#00ffff,0.45)");

	/* 3. the chords heard of the progression (its name is the header's) */
	assert.equal(texts[10], "fillText(I–IV–V–I, 2, 93)");

	/* 4. the live chord grows with time while playing */
	const widths = (playing: boolean): number =>
	{
		const g = rig(s, playing);

		g.func.draw(0, 0.016);
		g.logs.func.length = 0;
		g.func.draw(250, 0.25);
		const bars = g.logs.func.filter((l) => l.startsWith("fillRect("))
			.map((l) => l.slice(9, -1).split(", "))
			.filter((a) => a[3] === "41");

		return Number(bars[bars.length - 1][2]);
	};

	assert.ok(widths(true) > widths(false));
});

test(
	"B3 Scale draws 12 degree bars above the tonic from prof, the mode's " +
	"notes outlined and its colour note lit; no mode chip on the picture",
	() =>
{
	const s = with_stats(golden_stats(), { mode: MIXOLYDIAN });
	const r = rig(s);

	r.scale.draw(0, 0.1);
	const log = r.logs.scale;

	/* 1. 7 outlines for the 7 notes of the mode, the lit one in accent */
	assert.equal(log.filter((l) => l.startsWith("strokeRect(")).length, 7);
	assert.equal(log.filter((l) => l === "strokeStyle = #ffb23c").length, 1);

	/* 2. 12 bars; the most used degree (the 5th, 22.8 %) is full height */
	const bars = log.filter((l) => l.startsWith("fillRect("));

	assert.equal(bars.length, 12);
	const tall = bars.filter((l) =>
		Number(l.slice(9, -1).split(", ")[3]) > 71.99);

	assert.equal(tall.length, 1);

	/* the colour note's bar and its label are lit in accent */
	assert.equal(log.filter((l) => l === "fillStyle = #ffb23c").length, 2);

	/* 3. the degree names and the notes above the tonic G */
	const names = log.filter((l) => l.startsWith("fillText("))
		.map((l) => l.split(", ")[0].slice(9));

	assert.deepEqual(names.slice(0, 6), ["1", "G", "♭2", "G#", "2", "A"]);

	/* 4. with the cells shown, no "G Mixolydian · ♭7" chip on the picture:
		the header has it */
	const tags: string[] = [];
	const deps = fake_tile_deps("scale", {
		feed: { ...fake_feed(), stats: () => s },
		surface: {
			...fake_surface(), tag: (_c, l) =>
			{
				tags.push(l.txt);
			},
		},
		carries_values: () => true,
	});
	const scale = tile_harmony_create(() => deps)[2];

	scale.draw(0, 0.1);
	assert.deepEqual(tags, []);
	assert.ok(!deps.log.some((l) => l.includes("Mixolydian")), "no mode text");
});

test(
	"B4 The explanation tables FUNC_NOTE, PROG_NOTE, PROG_APPROX, " +
	"MODE_NOTE, DEG move unchanged (they are data: FLOW-4) into " +
	"harmony_notes.ts",
	() =>
{
	/* 1. the hash of the five tables as the old hud.ts declares them */
	const text = JSON.stringify({ DEG, FUNC_NOTE, PROG_NOTE, PROG_APPROX,
		MODE_NOTE });

	assert.equal(golden_sha_text(text),
		"3883975a963dcc27de28db42db2ab0e1775daf269b42eb5aeb1a781613145df0");

	/* 2. and a few rows in the clear */
	assert.equal(DEG.length, 12);
	assert.equal(Object.keys(PROG_NOTE).length, 15);
	assert.equal(FUNC_NOTE.tonic, "home: stable, feels resolved");
	assert.equal(MODE_NOTE.Lydian,
		"major with a raised 4th: floating, dreamy (film scores)");
});

test(
	"B5 When stats() is null, then draw shows the empty frame (grid, axes, " +
	"ticks) and view / cells are not called",
	() =>
{
	const r = rig(null);

	/* 1. each tile draws its waiting picture and answers no hover */
	r.harm.draw(0, 0.016);
	r.func.draw(0, 0.016);
	r.scale.draw(0, 0.016);
	assert.ok(r.logs.harm.includes("fillText(–, 100, 50)"));
	assert.ok(r.logs.harm.filter((l) => l.startsWith("arc(")).length === 24);
	assert.ok(r.logs.func.includes(
		"fillText(listening for chords in a key…, 2, 50)"));
	assert.ok(r.logs.scale.includes("fillText(needs a key, 2, 50)"));
	assert.equal(r.harm.readout(100, 50), "");
	assert.equal(r.func.readout(10, 10), "");
	assert.equal(r.scale.readout(10, 10), "");

	/* 2. a key that is not sure shows the same waiting text */
	const weak = rig(with_stats(golden_stats(), { keyScore: 0.4 }));

	weak.func.draw(0, 0.016);
	weak.scale.draw(0, 0.016);
	assert.ok(weak.logs.func.some((l) => l.includes("listening for chords")));
	assert.ok(weak.logs.scale.some((l) => l.includes("needs a key")));
});

test(
	"B6 cells(s) returns the same cells, in the same order and priorities, " +
	"as the old face* function (compare the h strings and p values on a " +
	"stats object taken from tests/golden/data/engine_*.json)",
	() =>
{
	const s = golden_stats();
	const r = rig(s);

	/* 1. harmony: key, camelot, tune, chord, r, rel, prev, bass, alts, A4 */
	assert.deepEqual(face(r.harm, s), [
		"1|<i>key</i> <b>G maj</b>",
		"1|<i>camelot</i> 9B",
		"1|<i>tune</i> +0<i> ¢</i>",
		"0|<i>chord</i> G",
		"2|<i>r</i> 0.89",
		"2|<i>rel</i> Em",
		"2|<i>prev</i> D C",
		"2|<i>bass</i> G2",
		"3|<i>alt</i> D<i> .86</i>",
		"3|<i>alt</i> Bm<i> .78</i>",
		"3|<i>A4</i> 440.1<i> Hz</i>",
	]);

	/* 2. functions: an approx named progression */
	assert.deepEqual(face(r.func, s), [
		"0|<i>now</i> <b>I</b><i> G</i>",
		"1|<i>function</i> tonic",
		"1|<i>progression</i> ≈ 小室進行 Komuro",
		"2|<i>as</i> I–IV–V–I",
		"2|<i>last</i> V I IV V I",
		"3|<i>key</i> G maj",
	]);

	/* 3. scale: no colour note, then one */
	assert.deepEqual(face(r.scale, s), [
		"0|<i>mode</i> <b>Ionian (major)</b>",
		"1|<i>colour</i> –",
		"2|<i>tonic</i> G",
		"3|<i>scale</i> 1 2 3 4 5 6 7",
	]);
	assert.deepEqual(face(r.scale, with_stats(s, { mode: MIXOLYDIAN })), [
		"0|<i>mode</i> <b>Mixolydian</b>",
		"1|<i>colour</i> ♭7",
		"2|<i>tonic</i> G",
		"2|<i>♭7</i> 1%<i> of notes</i>",
		"3|<i>scale</i> 1 2 3 4 5 6 ♭7",
	]);

	/* 4. an unnamed loop, and nothing known yet */
	const loop = with_stats(s, {
		prog: { ...s.prog!, unnamed: true }, roman: "",
	});

	assert.equal(face(r.func, loop)[0], "0|<i>now</i> –<i> G</i>");
	assert.equal(
		face(r.func, loop)[2], "1|<i>progression</i> <i>unnamed loop</i>");
	const none = with_stats(s, {
		key: "", relKey: "", camelot: "", keyTop: [["G major", 0.9]],
		chordScore: 0.3, bass: "", chords: [], mode: null, prog: null,
		roman: "", func: "", timeline: [],
	});

	assert.deepEqual(face(r.func, none), [
		"0|<i>now</i> –", "1|<i>function</i> –", "1|<i>progression</i> –",
		"2|<i>as</i> –", "2|<i>last</i> –", "3|<i>key</i> –",
	]);
	assert.deepEqual(face(r.scale, none), [
		"0|<i>mode</i> –", "1|<i>colour</i> –", "2|<i>tonic</i> –",
		"3|<i>scale</i> –",
	]);
	assert.deepEqual(face(r.harm, none).slice(0, 10), [
		"1|<i>key</i> –", "1|<i>camelot</i> –", "1|<i>tune</i> +0<i> ¢</i>",
		"0|<i>chord</i> –", "2|<i>r</i> 0.89", "2|<i>rel</i> –",
		"2|<i>prev</i> –", "2|<i>bass</i> –", "3|<i>alt</i> –",
		"3|<i>alt</i> –",
	]);
});

test(
	"B7 readout returns the same text as the old branch of readout() for " +
	"the same state",
	() =>
{
	const s = golden_stats();
	const r = rig(s);

	/* 1. harmony: the middle, a wedge, a chord-tone wedge, outside */
	assert.equal(r.harm.readout(100, 50),
		"chord G (0.98) · key G major r 0.89 · D major 0.86 · B minor 0.78");
	assert.equal(r.harm.readout(100, 10),
		"C · chroma 0.01 · circle of fifths");
	assert.equal(r.harm.readout(120, 15),
		"G · chroma 0.81 · in G · circle of fifths");
	assert.equal(r.harm.readout(0, 0), "");

	/* 2. functions: the name line, a chord of the strip, the live chord */
	assert.equal(r.func.readout(10, 90),
		"小室進行 · Komuro (vi IV V I in major terms): "
		+ `${PROG_NOTE.Komuro} (${PROG_APPROX})`);
	assert.equal(r.func.readout(0, 60),
		"V = D · dominant · held 2.1 s — "
		+ "tension that wants to resolve to the tonic");
	assert.equal(r.func.readout(10, 10),
		"G is I in G major: tonic — home: stable, feels resolved");
	const loop = rig(with_stats(s, { prog: { ...s.prog!, unnamed: true } }));

	assert.equal(loop.func.readout(10, 90),
		"I–IV–V–I: a chord loop with no common name, repeated twice in a row");
	const none = rig(with_stats(s, { roman: "", timeline: [] }));

	assert.equal(none.func.readout(10, 10),
		"roman numerals need a confident key and chord");

	/* 3. scale: the tonic, a degree outside the mode, a colour note */
	assert.equal(r.scale.readout(0, 0),
		"1 (G): 20% of the notes · in Ionian (major) · "
		+ "Ionian (major): the plain major scale");
	assert.equal(r.scale.readout(20, 0),
		"♭2 (G#): 1% of the notes · outside the mode · "
		+ "Ionian (major): the plain major scale");
	const mix = rig(with_stats(s, { mode: MIXOLYDIAN }));

	assert.equal(mix.scale.readout(170, 0),
		"♭7 (F): 1% of the notes · in Mixolydian — ♭7: "
		+ "major with a flat 7th: bluesy, rock (Sweet Home Alabama)");
	const nomode = rig(with_stats(s, { mode: null }));

	assert.equal(nomode.scale.readout(0, 0),
		"the scale degrees a track uses need a key first");
});

test(
	"B8 view(s) gives the header words and the numbers as parts, the most " +
	"important first; the chords line leaves the progression to the header",
	() =>
{
	const s = golden_stats();
	const r = rig(s);
	const parts = (t: t_tile, st: t_stats): [string[], string[]] =>
		[t.view(st).em, t.view(st).nums];

	/* 1. harmony: the key and its camelot; the chord, r and tune */
	assert.deepEqual(parts(r.harm, s), [["G major", "9B"],
		["<i>chord</i> G", "<i>r</i> 0.89", "<i>tune</i> +0¢"]]);
	assert.deepEqual(r.harm.view(with_stats(s, { keyScore: 0.4 })).em, []);

	/* 2. functions: the progression is the header's, never the line's */
	assert.deepEqual(parts(r.func, s),
		[["≈ 小室進行"], ["G <i>=</i> I", "tonic"]]);
	const named = with_stats(s, {
		prog: { ...s.prog!, jp: "", approx: false,
			name: "Aeolian loop (i-♭VII-♭VI)" },
	});

	assert.deepEqual(parts(r.func, named),
		[["Aeolian loop", "i-♭VII-♭VI"], ["G <i>=</i> I", "tonic"]]);
	assert.deepEqual(r.func.view(with_stats(s, { prog: null })).em,
		["I", "tonic"]);
	assert.deepEqual(r.func.view(with_stats(s, { roman: "" })).nums,
		["<i>listening for chords in a key…</i>"]);

	/* 3. scale: the tonic and mode, its bracket apart; colour and tonic */
	assert.deepEqual(parts(r.scale, s), [["G Ionian", "major"],
		["<i>no colour note</i>", "<i>tonic</i> G"]]);
	assert.deepEqual(parts(r.scale, with_stats(s, { mode: MIXOLYDIAN })),
		[["G Mixolydian"], ["<b>♭7</b>", "<i>tonic</i> G"]]);
	assert.deepEqual(parts(r.scale, with_stats(s, { mode: null })),
		[[], ["<i>needs a key</i>"]]);
});

/* a chord of the strip, one second long */
function step(roman: string): t_stats["timeline"][number]
{
	return { name: "C", roman, func: "tonic", kind: "tonic", dur: 1 };
}

test(
	"B9 A chord of the strip shows its numeral only when the text fits its " +
	"block with 2 px of air each side; else no label (hover tells it)",
	() =>
{
	/* 1. six blocks of about 37.7 px (the newest still 0.3 s): "VIIsus2"
		is 42 px wide (6 px a letter here), "IV" 12 px */
	const tl = ["VIIsus2", "IV", "IIIsus4", "i", "VIsus4/I", "V"].map(step);
	const r = rig(with_stats(golden_stats(), { timeline: tl }));

	r.func.draw(0, 0.016);
	const labels = r.logs.func.filter((l) => l.startsWith("fillText("))
		.map((l) => l.slice(9).split(", ")[0]);

	/* 2. only the numerals that fit: the long ones and the newest are not */
	assert.deepEqual(labels.slice(3, -1), ["IV", "i"]);
});

test(
	"B10 The line under the strip says only what the header does not: the " +
	"chords heard of the progression; an unnamed loop draws no line",
	() =>
{
	const s = golden_stats();
	const at_line = (st: t_stats): string[] =>
	{
		const r = rig(st);

		r.func.draw(0, 0.016);
		return r.logs.func.filter((l) =>
			l.startsWith("fillText(") && l.endsWith(", 2, 93)"));
	};

	/* 1. named: the romans heard, not the name the header already has */
	assert.deepEqual(at_line(s), ["fillText(I–IV–V–I, 2, 93)"]);

	/* 2. an unnamed loop: the header says "loop I–IV–V–I", nothing more */
	assert.deepEqual(
		at_line(with_stats(s, { prog: { ...s.prog!, unnamed: true } })), []);

	/* 3. no progression yet says so */
	assert.deepEqual(at_line(with_stats(s, { prog: null })),
		["fillText(no named progression yet, 2, 93)"]);
});

/* "#rrggbb" or "rgba(#rrggbb,a)" over `under` to [r, g, b] */
function paint(css: string, under: number[]): number[]
{
	const m = /^rgba\((#[0-9a-f]{6}),(.+)\)$/.exec(css);
	const hex = m ? m[1] : css;
	const a = m ? Number(m[2]) : 1;
	const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

	return rgb.map((v, i) => under[i] + (v - under[i]) * a);
}

/* the WCAG contrast of two colours */
function contrast(a: number[], b: number[]): number
{
	/* 1. the relative luminance of each, linear light weighted */
	const lum = (rgb: number[]): number =>
	{
		const [r, g, bl] = rgb.map((v) =>
		{
			const c = v / 255;

			return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});

		return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
	};

	/* 2. the lighter over the darker */
	const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);

	return (hi + 0.05) / (lo + 0.05);
}

test(
	"B11 Every note name of the circle reads at a contrast of 4.5 or more " +
	"against its wedge; the lit wedges (chroma above 0.6) are filled " +
	"brighter than every other",
	() =>
{
	/* 1. the 12 pitch classes heard from 0 to 1 */
	const chroma = Array.from({ length: 12 }, (_, i) => i / 11);
	const r = rig(with_stats(golden_stats(), { chroma }));

	r.harm.draw(0, 0.016);

	/* 2. per wedge: its fills over black, then the colour of its name */
	let wedge = [0, 0, 0];
	let style = "";
	let alpha = 0;
	const lit: number[] = [];
	const unlit: number[] = [];

	/* the ring only: the chord name in the middle comes after its font */
	const ring = r.logs.harm.slice(
		0, r.logs.harm.lastIndexOf("font = 13px monospace"));

	for (const l of ring)
	{
		const name = /^fillText\(([A-G]#?), /.exec(l);

		if (l.startsWith("fillStyle = "))
			style = l.slice(12);
		else if (l === "fill()" && style.startsWith("rgba("))
		{
			wedge = paint(style, wedge);
			alpha = Number(style.slice(style.indexOf(",") + 1, -1));
		}
		else if (l === "fill()")
		{
			wedge = paint(style, [0, 0, 0]);
			alpha = 0;
		}
		else if (name)
		{
			/* 3. the name against its wedge, sorted by its chroma */
			const c = contrast(paint(style, wedge), wedge);

			assert.ok(c >= 4.5, `${l} ${style}: ${c.toFixed(2)}`);
			if (chroma[NOTES.indexOf(name[1])] > 0.6)
				lit.push(alpha);
			else
				unlit.push(alpha);
		}
	}

	/* 4. the lit wedges stand out: brighter than every unlit one */
	assert.equal(lit.length + unlit.length, 12);
	assert.ok(Math.min(...lit) > Math.max(...unlit) + 0.1);
});
