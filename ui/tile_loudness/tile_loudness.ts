// ui/tile_loudness: the loudness tile. The 20 s history of M, S and peak, the I
// line, the LRA band, its header words, numeric face and hover text.
import type {
	t_cell, t_stats, t_tile, t_tile_view,
} from "../../shared/index.ts";
import type {
	t_loudness_history, t_tile_deps,
} from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import {
	format_num, format_signed, format_word_plr,
} from "../format/index.ts";
import { face_cell } from "../faces/index.ts";

/* the vertical scale of the history, dB: nothing under LOUD_LO is drawn */
const LOUD_LO = -42;
const LOUD_HI = 0;
/* The scale ends at LOUD_NEAR while everything shown stays LOUD_ROOM above
 * it, so music at the streaming level fills the picture; a quiet passage
 * on screen takes it down to LOUD_LO for as long as it is shown. */
const LOUD_NEAR = -28;
const LOUD_ROOM = 2;
/* the row above the history that the legend has to itself, css pixels */
const LEGEND_ROW = 13;

/* the rules drawn across the history, dB; -14 is the streaming target */
const LOUD_RULES = [0, -14, -28, -42];

/* the peak is held over this many 100 ms steps: gap = punch */
const PEAK_HOLD = 4;

/* the geometry of one frame: size, the samples drawn and their x */
type t_loud_frame =
{
	w: number;
	h: number;
	pad_y: number;
	/* the y where the history starts, under the legend's row */
	top: number;
	/* the level at the bottom of the history: LOUD_NEAR or LOUD_LO */
	lo: number;
	n: number;
	x0: number;
	step: number;
};

/* the three series drawn, n samples each, oldest first */
type t_loud_series =
{
	m: Float64Array;
	s: Float64Array;
	p: Float64Array;
};

/* the colour and width of one polyline, in css pixels */
type t_loud_line =
{
	col: string;
	width: number;
};

/* a run of samples, first and last index inclusive */
type t_loud_run = [number, number];

/* a value is drawn when it is finite and within the scale */
function loud_ok(v: number): boolean
{
	return Number.isFinite(v) && v >= LOUD_LO;
}

/* the y of a level in the history: LOUD_HI at the top, f.lo at the bottom */
function loud_y(f: t_loud_frame, v: number): number
{
	const unit = (lib_clamp(v, f.lo, LOUD_HI) - f.lo) / (LOUD_HI - f.lo);

	return f.top + (1 - unit) * (f.h - f.top - f.pad_y);
}

/* the bottom of the scale for what is shown: LOUD_NEAR, or LOUD_LO when a
 * drawn sample of M or S comes within LOUD_ROOM of it */
function loud_scale_lo(sr: t_loud_series, n: number): number
{
	for (let i = 0; i < n; i++)
	{
		const low = Math.min(
			loud_ok(sr.m[i]) ? sr.m[i] : 0, loud_ok(sr.s[i]) ? sr.s[i] : 0);

		if (low < LOUD_NEAR + LOUD_ROOM)
			return LOUD_LO;
	}
	return LOUD_NEAR;
}

/* sample i of the last n; the ring has the newest at (count - 1) % length */
function loud_at(
	arr: Float64Array, count: number, n: number, i: number): number
{
	const len = arr.length;

	return arr[(((count - n + i) % len) + len) % len];
}

/* the peak of each sample and the 3 before it: the held peak */
function loud_peak_held(raw: Float64Array): Float64Array
{
	/* 1. each sample takes the highest of its window */
	const held = new Float64Array(raw.length);

	for (let i = 0; i < raw.length; i++)
	{
		let p = -Infinity;

		for (let k = Math.max(0, i - PEAK_HOLD + 1); k <= i; k++)
			p = Math.max(p, raw[k]);
		held[i] = p;
	}
	return held;
}

/* the last n samples of the history, as drawn: the peak is held */
function loud_series(hist: t_loudness_history, n: number): t_loud_series
{
	/* 1. read each ring into a row of n samples, oldest first */
	const m = new Float64Array(n);
	const s = new Float64Array(n);
	const raw_p = new Float64Array(n);

	for (let i = 0; i < n; i++)
	{
		m[i] = loud_at(hist.m, hist.count, n, i);
		s[i] = loud_at(hist.s, hist.count, n, i);
		raw_p[i] = loud_at(hist.p, hist.count, n, i);
	}
	/* 2. the peak of the window, held */
	return { m, s, p: loud_peak_held(raw_p) };
}

/* the frame for the canvas and the history: n samples fill the width */
function loud_frame(
	w: number, h: number, dpr: number,
	hist: t_loudness_history): t_loud_frame
{
	/* 1. the samples drawn and the step between them */
	const len = hist.m.length;
	const n = Math.min(len, hist.count);
	const step = w / (len - 1);

	/* 2. the newest sample sits at the right edge; the scale is set by
	 * what is shown (loud_draw) */
	return {
		w, h, pad_y: 3 * dpr, top: (LEGEND_ROW + 3) * dpr, lo: LOUD_LO,
		n, step, x0: w - (n - 1) * step,
	};
}

/* the rules behind the history, the streaming target in accent */
function loud_draw_rules(deps: t_tile_deps, f: t_loud_frame): void
{
	/* 1. each rule as a hairline across the width */
	const ctx = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();

	for (const v of LOUD_RULES.filter((r) => r >= f.lo))
	{
		ctx.fillStyle = v === -14
			? deps.theme.rgba(roles.accent, 0.35)
			: roles.surface1;
		const y = Math.round(loud_y(f, v));

		ctx.fillRect(0, y, f.w, Math.max(1, dpr * 0.75));
	}
}

/* the LRA band, shaded between its two edges; nothing without stats */
function loud_draw_lra(
	deps: t_tile_deps, f: t_loud_frame, s: t_stats | null): void
{
	/* 1. the band needs its low edge; the high edge is read with it */
	const lo = s?.lraLo ?? NaN;
	const hi = s?.lraHi ?? NaN;

	if (!Number.isFinite(lo))
		return;
	/* 2. the shaded band from the high edge down to the low one */
	deps.ctx.fillStyle = deps.theme.rgba(deps.theme.roles().fg, 0.06);
	deps.ctx.fillRect(0, loud_y(f, hi), f.w, loud_y(f, lo) - loud_y(f, hi));
}

/* the polygon of one run: the peak going forward, M coming back */
function loud_fill_run(
	ctx: CanvasRenderingContext2D, f: t_loud_frame,
	sr: t_loud_series, run: t_loud_run): void
{
	const [first, last] = run;

	ctx.beginPath();
	for (let k = first; k <= last; k++)
		ctx.lineTo(f.x0 + k * f.step, loud_y(f, sr.p[k]));
	for (let k = last; k >= first; k--)
		ctx.lineTo(f.x0 + k * f.step, loud_y(f, sr.m[k]));
	ctx.closePath();
	ctx.fill();
}

/* the shaded gap between peak and M, one polygon per run of valid samples */
function loud_draw_gap(
	deps: t_tile_deps, f: t_loud_frame, sr: t_loud_series): void
{
	/* 1. both edges must be valid to shade a sample */
	const ctx = deps.ctx;
	const both = (i: number): boolean =>
		loud_ok(sr.p[i]) && loud_ok(sr.m[i]);

	ctx.fillStyle = deps.theme.rgba(deps.theme.roles().accent, 0.16);
	/* 2. each run from its first valid sample to its last */
	for (let i = 0; i < f.n;)
	{
		if (!both(i))
		{
			i++;
			continue;
		}
		let j = i;

		while (j + 1 < f.n && both(j + 1))
			j++;
		if (j > i)
			loud_fill_run(ctx, f, sr, [i, j]);
		i = j + 1;
	}
}

/* one series as a polyline; an invalid sample lifts the pen */
function loud_stroke(
	deps: t_tile_deps, f: t_loud_frame, arr: Float64Array,
	line: t_loud_line): void
{
	/* 1. the path: move to the first valid sample, line to the rest */
	const ctx = deps.ctx;
	let pen = false;

	ctx.beginPath();
	for (let i = 0; i < f.n; i++)
	{
		const v = arr[i];

		if (!loud_ok(v))
		{
			pen = false;
			continue;
		}
		const x = f.x0 + i * f.step;
		const y = loud_y(f, v);

		if (pen)
			ctx.lineTo(x, y);
		else
			ctx.moveTo(x, y);
		pen = true;
	}
	/* 2. the stroke in the line's colour and width */
	ctx.strokeStyle = line.col;
	ctx.lineWidth = line.width * deps.surface.dpr();
	ctx.stroke();
}

/* the I line, dashed across the whole width */
function loud_draw_integrated(
	deps: t_tile_deps, f: t_loud_frame, integ: number): void
{
	/* 1. the dash pattern is set and cleared around the one line */
	const ctx = deps.ctx;
	const dpr = deps.surface.dpr();
	const y = loud_y(f, integ);

	ctx.setLineDash([4 * dpr, 3 * dpr]);
	ctx.beginPath();
	ctx.moveTo(0, y);
	ctx.lineTo(f.w, y);
	ctx.strokeStyle = deps.theme.rgba(deps.theme.roles().fg, 0.7);
	ctx.lineWidth = dpr;
	ctx.stroke();
	ctx.setLineDash([]);
}

/* the rule labels at the right edge and the I value at the left */
function loud_draw_labels(
	deps: t_tile_deps, f: t_loud_frame, integ: number): void
{
	/* 1. the rule labels, on the right; the font is set by the caller */
	const ctx = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();
	const tag = (txt: string, y: number): void =>
		deps.surface.tag(ctx, {
			txt, x: f.w - 2 * dpr, y, col: roles.muted, align: "right",
		});

	tag("0", loud_y(f, 0) + 6 * dpr);
	tag("−14 stream", loud_y(f, -14) - 6 * dpr);
	tag("−28", loud_y(f, -28) - 6 * dpr);
	if (f.lo < -28)
		tag("−42", loud_y(f, -42) - 6 * dpr);
	/* 2. the I value, on the left, beside its line */
	if (!loud_ok(integ))
		return;
	const side = loud_y(f, integ) > f.h / 2 ? -7 : 7;

	deps.surface.tag(ctx, {
		txt: `I ${integ.toFixed(1)}`,
		x: 2 * dpr,
		y: loud_y(f, integ) + side * dpr,
		col: roles.fg,
		align: "left",
	});
}

/* the legend: the series names, with their live values when a face carries
	them; it stops before it runs into the right edge */
function loud_draw_legend(
	deps: t_tile_deps, f: t_loud_frame, sr: t_loud_series): void
{
	/* 1. the values are printed only when the picture is not carrying them */
	const ctx = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();
	const live = deps.carries_values("loud") && f.n > 0;
	const value = (arr: Float64Array): string =>
		live ? ` ${format_num(arr[f.n - 1])}` : "";
	const items: [string, string][] = [
		[`peak${value(sr.p)}`, roles.subtle],
		[`M${value(sr.m)}`, roles.accent],
		[`S${value(sr.s)}`, roles.fg],
		["- - I", roles.fg],
		["▒ LRA", roles.muted],
		["gap = punch", roles.muted],
	];
	/* 2. each item after the last, while it fits */
	let lx = 2 * dpr;

	for (const [txt, col] of items)
	{
		const w = ctx.measureText(txt).width;

		if (lx + w > f.w - 30 * dpr)
			break;
		deps.surface.tag(ctx, {
			txt, x: lx, y: (LEGEND_ROW / 2 + 1) * dpr, col, align: "left",
		});
		lx += w + 8 * dpr;
	}
}

/* the history: clear, grid, band, gap and the three lines, then the I line,
	the labels and the legend on top */
function loud_draw(deps: t_tile_deps): void
{
	/* 1. the frame and the series of this draw, from the one stats read */
	const hist = deps.feed.loudness_history();
	const s = deps.feed.stats();
	const f = loud_frame(
		deps.canvas.width, deps.canvas.height, deps.surface.dpr(), hist);
	const sr = loud_series(hist, f.n);
	const integ = s?.I ?? NaN;

	f.lo = loud_scale_lo(sr, f.n);
	const roles = deps.theme.roles();

	deps.ctx.clearRect(0, 0, f.w, f.h);
	/* 2. the grid, the band, then the history: peak, S and M on top */
	loud_draw_rules(deps, f);
	loud_draw_lra(deps, f, s);
	loud_draw_gap(deps, f, sr);
	loud_stroke(deps, f, sr.p, {
		col: deps.theme.rgba(roles.subtle, 0.7), width: 1,
	});
	loud_stroke(deps, f, sr.s, { col: roles.fg, width: 1.5 });
	loud_stroke(deps, f, sr.m, { col: roles.accent, width: 1.5 });
	/* 3. the I line, its labels and the legend */
	if (loud_ok(integ))
		loud_draw_integrated(deps, f, integ);
	deps.ctx.font = deps.surface.font(9);
	loud_draw_labels(deps, f, integ);
	loud_draw_legend(deps, f, sr);
}

/* the header word: clipping, then over 0 dBTP, then the PLR word */
function loud_word(s: t_stats): string
{
	if (s.clips)
		return "clipping!";
	if (s.TPmax > 0)
		return "over 0 dBTP";
	if (Number.isFinite(s.PLR))
		return format_word_plr(s.PLR);
	return "";
}

/* the level: 2 for clips or over 0 dBTP, 1 when crushed, else 0 */
function loud_level(s: t_stats): 0 | 1 | 2
{
	if (s.clips || s.TPmax > 0)
		return 2;
	if (s.PLR < 8)
		return 1;
	return 0;
}

/* the stream target as an arrow and the distance from -14 LUFS */
function loud_stream(integ: number): string
{
	if (!Number.isFinite(integ))
		return "";
	const arrow = integ > -14 ? "↓" : "↑";

	return `<i>stream</i> ${arrow}${format_num(Math.abs(integ + 14))}`;
}

/* the one-line numbers under the header */
function loud_nums(s: t_stats): string[]
{
	return [
		`<i>M</i> ${format_num(s.M)}`, `<i>S</i> ${format_num(s.S)}`,
		`<i>I</i> ${format_num(s.I)}`, `<i>LRA</i> ${format_num(s.LRA)}`,
		`<i>TP</i> ${format_num(s.TPmax)}`, loud_stream(s.I),
	];
}

/* the header word, the numbers and the level of the tile */
function loud_view(s: t_stats): t_tile_view
{
	return { em: [loud_word(s)], nums: loud_nums(s), level: loud_level(s) };
}

/* the cells of the numeric face: the loudness, the peaks and the dynamics */
function loud_cells(deps: t_tile_deps, s: t_stats): t_cell[]
{
	/* 1. the headline and the dynamics: M, S, I, the peaks, PLR, LRA */
	const head: t_cell[] = [
		face_cell("M", format_num(s.M), "LUFS", 0),
		face_cell("S", format_num(s.S), "", 0),
		face_cell("I", format_num(s.I), "", 0),
		face_cell("TP max",
			s.TPmax > 0 ? `<u>${format_num(s.TPmax)}</u>` : format_num(s.TPmax),
			"dBTP", 1),
		face_cell("PLR", format_num(s.PLR), "", 1),
		face_cell("LRA", format_num(s.LRA), "LU", 1),
		face_cell("PSR", format_num(s.PSR), "", 2),
		face_cell("DR", lib_is_finite(s.DR) ? String(Math.round(s.DR)) : "–",
			"", 2),
		face_cell("crest", format_num(s.crest), "", 2),
	];
	/* 2. the detail: compensation, the heard tap, then the deep values */
	const heard = deps.feed.dsp_load().heard;
	const gain = deps.player.gain_db();
	const more: t_cell[] = [
		gain
			? face_cell("comp", format_signed(gain), "dB", 2)
			: face_cell("comp", "none", "", 3),
		face_cell("heard I", heard ? format_num(heard.I) : "–", "",
			heard ? 2 : 3),
		face_cell("heard M", heard ? format_num(heard.M) : "–", "", 3),
		face_cell("M max", format_num(s.Mmax), "", 3),
		face_cell("S max", format_num(s.Smax), "", 3),
		face_cell("range",
			`${format_num(s.lraLo)}…${format_num(s.lraHi)}`, "", 3),
		face_cell("TP", format_num(s.TP), "", 3),
		face_cell("SPK max", format_num(s.SPKmax), "", 3),
		face_cell("hits", `${Math.round(s.hits)}/s`, "", 3),
		face_cell("overs", s.overs ? `<u>${s.overs}</u>` : "0", "",
			s.overs ? 1 : 3),
		face_cell("clips", s.clips ? `<u>${s.clips}</u>` : "0", "",
			s.clips ? 1 : 3),
	];
	return [...head, ...more];
}

/* the hover text: the history sample under x, or the help for the strip */
function loud_readout(deps: t_tile_deps, x: number): string
{
	/* 1. nothing to say before the first stats */
	if (!deps.feed.stats())
		return "";
	/* 2. the sample under x: the history is drawn newest at the right */
	const hist = deps.feed.loudness_history();
	const w = deps.canvas.width;
	const len = hist.m.length;
	const n = Math.min(len, hist.count);
	const step = w / (len - 1);
	const i = Math.round((x - (w - (n - 1) * step)) / step);

	if (i < 0 || i >= n)
		return "loudness history (20 s): M = 400 ms, S = 3 s, I = whole track (gated; the last hour of a longer one), shaded = peak-to-M gap"; // style-ok: one help string the user reads whole
	const at = (arr: Float64Array): string =>
		format_num(loud_at(arr, hist.count, n, i));

	return `${((n - 1 - i) / 10).toFixed(1)} s ago · M ${at(hist.m)}`
		+ ` · S ${at(hist.s)} · peak ${at(hist.p)} dBTP`;
}

/* the one t_tile of this folder, its methods closed over its deps */
function loud_tile(deps: t_tile_deps): t_tile
{
	return {
		id: "loud",
		speed: "slow",
		draw: () => loud_draw(deps),
		view: (s) => loud_view(s),
		cells: (s) => loud_cells(deps, s),
		readout: (x) => loud_readout(deps, x),
	};
}

export function tile_loudness_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	return [loud_tile(deps_for("loud"))];
}
