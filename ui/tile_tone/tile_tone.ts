// ui/tile_tone: the tone tile. The long-term spectrum against pink, with its
// tilt and the centroid, 95 % and bandwidth markers. Contract: CONTRACT.md.
import {
	FMAX, FMIN, LOG_SPAN, ROWS,
	type t_cell, type t_stats, type t_tile, type t_tile_view,
} from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import { face_cell } from "../faces/index.ts";
import {
	format_hz, format_num, format_signed, format_word_bright,
	format_word_texture,
} from "../format/index.ts";

/* the plot is 24 dB either side of pink; margins in css px, top and bottom */
const DB_RANGE = 24;
const TOP_PX = 12;
const BOTTOM_PX = 10;
/* a level under this is silence: the spectrum lifts its pen */
const SILENT_DB = -200;
/* pink falls 3 dB per octave: the tilt line is turned by this much */
const PINK_SLOPE = -3;
/* marker rows in css px: one row per marker, so no two labels meet */
const ROW_PX = 9;
const CENTROID_ROW = 0;
const ROLLOFF_ROW = ROW_PX;
const CUTOFF_ROW = 2 * ROW_PX;
/* the gap between a marker's line and its label, css px */
const LABEL_GAP_PX = 2;
/* a bandwidth under this is drawn as a marker; a wall unit is under this */
const CUTOFF_MARK_HZ = 19500;
const WALL_UNIT_HZ = 21000;

/* what one draw of the plot reads, fixed for the whole frame */
type t_tone_frame =
{
	deps: t_tile_deps;
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	dpr: number;
	roles: Record<string, string>;
};

/* a marker: its frequency, colour, label and the row the label sits on */
type t_tone_mark =
{
	freq: number;
	col: string;
	label: string;
	row: number;
};

/* y of a level d dB on the plot: 0 dB in the middle, clamped to the range */
function tile_tone_y(d: number, h: number, dpr: number): number
{
	const top = TOP_PX * dpr;
	const bot = h - BOTTOM_PX * dpr;
	const mid = (top + bot) / 2;
	const span = (bot - top) / 2;
	const level = lib_clamp(d, -DB_RANGE, DB_RANGE) / DB_RANGE;

	return mid - level * span;
}

/* the mean of the long-term spectrum from 100 Hz to 10 kHz: the 0 dB line */
function tile_tone_ref(lt: Float32Array): number
{
	/* 1. sum and count the rows between 100 Hz and 10 kHz that are heard */
	let sum = 0;
	let n = 0;

	for (let r = 0; r < ROWS; r++)
	{
		const f = FMIN * Math.exp((LOG_SPAN * (r + 0.5)) / ROWS);

		if (f >= 100 && f <= 10000 && lt[r] > SILENT_DB)
		{
			sum += lt[r];
			n++;
		}
	}
	return n ? sum / n : NaN;
}

function tile_tone_frame(deps: t_tile_deps): t_tone_frame
{
	return {
		deps,
		ctx: deps.ctx,
		w: deps.canvas.width,
		h: deps.canvas.height,
		dpr: deps.surface.dpr(),
		roles: deps.theme.roles(),
	};
}

/* the pink line at 0 dB and the rules at -12 and +12 dB */
function tile_tone_grid(f: t_tone_frame): void
{
	const line = Math.max(1, f.dpr);
	const rule = Math.max(1, f.dpr * 0.5);

	f.ctx.fillStyle = f.roles.surface2;
	f.ctx.fillRect(0, Math.round(tile_tone_y(0, f.h, f.dpr)), f.w, line);
	f.ctx.fillStyle = f.roles.surface1;
	for (const d of [-12, 12])
		f.ctx.fillRect(0, Math.round(tile_tone_y(d, f.h, f.dpr)), f.w, rule);
}

/* the spectrum minus its mean: a line, with a faint fill down to the axis */
function tile_tone_spectrum(f: t_tone_frame, ref: number): void
{
	/* 1. the line; a silent row lifts the pen */
	const shown = f.deps.feed.long_term_display();
	const c = f.ctx;

	c.beginPath();
	let pen = false;
	for (let r = 0; r < ROWS; r++)
	{
		const x = ((r + 0.5) / ROWS) * f.w;
		const v = shown[r];

		if (!(v > SILENT_DB))
		{
			pen = false;
			continue;
		}
		const y = tile_tone_y(v - ref, f.h, f.dpr);

		if (pen)
			c.lineTo(x, y);
		else
			c.moveTo(x, y);
		pen = true;
	}
	c.strokeStyle = f.roles.accent;
	c.lineWidth = 1.5 * f.dpr;
	c.stroke();
	/* 2. the fill: the path closes along the bottom edge */
	const base = f.h - BOTTOM_PX * f.dpr;

	c.lineTo(f.w, base);
	c.lineTo(0, base);
	c.closePath();
	c.fillStyle = f.deps.theme.rgba(f.roles.accent, 0.12);
	c.fill();
}

/* the least-squares tilt, dashed, turned to pass 0 dB at 1 kHz */
function tile_tone_tilt(f: t_tone_frame): void
{
	/* 1. no slope, no line */
	const slope = f.deps.feed.tone_display().slope;

	if (!lib_is_finite(slope))
		return;
	/* 2. the line from 100 Hz to 10 kHz, relative to pink */
	const k = slope - PINK_SLOPE;
	const surface = f.deps.surface;
	const c = f.ctx;

	c.setLineDash([4 * f.dpr, 3 * f.dpr]);
	c.beginPath();
	c.moveTo(surface.freq_x(100, f.w),
		tile_tone_y(k * Math.log2(0.1), f.h, f.dpr));
	c.lineTo(surface.freq_x(10000, f.w),
		tile_tone_y(k * Math.log2(10), f.h, f.dpr));
	c.strokeStyle = f.deps.theme.rgba(f.roles.fg, 0.7);
	c.lineWidth = f.dpr;
	c.stroke();
	c.setLineDash([]);
}

/* the left of a label tw wide: right of the line at x, else left of it,
	else against the right edge; never outside the canvas */
function tile_tone_label_x(f: t_tone_frame, x: number, tw: number): number
{
	const gap = LABEL_GAP_PX * f.dpr;

	if (x + gap + tw <= f.w)
		return x + gap;
	if (x - gap - tw >= 0)
		return x - gap - tw;
	return Math.max(0, f.w - tw);
}

/* a marker's rule, from under the label rows down to the axis */
function tile_tone_rule(f: t_tone_frame, m: t_tone_mark): void
{
	const x = f.deps.surface.freq_x(m.freq, f.w);

	f.ctx.fillStyle = m.col;
	f.ctx.fillRect(Math.round(x), 11 * f.dpr, Math.max(1, f.dpr),
		f.h - 21 * f.dpr);
}

/* a marker's label on its own row, beside its rule, inside the canvas, on a
	plate of the background so no other rule runs through it */
function tile_tone_label(f: t_tone_frame, m: t_tone_mark): void
{
	/* 1. the width and the left of the label */
	const c = f.ctx;

	c.font = f.deps.surface.font(8);
	c.textBaseline = "top";
	c.textAlign = "left";
	const tw = c.measureText(m.label).width;
	const lx = tile_tone_label_x(f, f.deps.surface.freq_x(m.freq, f.w), tw);
	const y = m.row * f.dpr;
	/* 2. the plate, one row high and the label's width, then the label */
	c.fillStyle = f.deps.theme.rgba(f.roles.bg, 0.8);
	c.fillRect(lx - f.dpr, y, tw + 2 * f.dpr, ROW_PX * f.dpr);
	c.fillStyle = m.col;
	c.fillText(m.label, lx, y);
}

/* the bandwidth marker: a wall in warn colour when steep, else plain bw */
function tile_tone_bandwidth(
	f: t_tone_frame, s: t_stats, freq: number, labelled: boolean): t_tone_mark
{
	const col = s.steep ? f.deps.theme.warn() : f.roles.muted;
	const word = s.steep ? "wall" : "bw";
	const value = labelled ? ` ${format_hz(s.cutoff)}` : "";

	return {
		freq,
		col,
		label: `${word}${value}`,
		row: CUTOFF_ROW,
	};
}

/* the centroid, 95 % and bandwidth markers on three label rows */
function tile_tone_markers(f: t_tone_frame, s: t_stats): void
{
	/* 1. the labels carry their values only when the picture is alone */
	const shape = f.deps.feed.tone_display();
	const labelled = f.deps.carries_values("tone");
	const marks: t_tone_mark[] = [{
		freq: shape.centroid,
		col: f.roles.accent,
		label: labelled ? `centroid ${format_hz(s.centroid)}` : "centroid",
		row: CENTROID_ROW,
	}, {
		freq: shape.rolloff,
		col: f.roles.subtle,
		label: labelled ? `95% ${format_hz(s.rolloff)}` : "95%",
		row: ROLLOFF_ROW,
	}];

	/* 2. the bandwidth only when it sits inside the plot */
	if (s.cutoff < CUTOFF_MARK_HZ)
		marks.push(tile_tone_bandwidth(f, s, shape.cutoff, labelled));
	/* 3. the plotted ones: every rule, then every label over the rules */
	const shown = marks.filter((m) =>
		lib_is_finite(m.freq) && m.freq > FMIN && m.freq < FMAX);

	for (const m of shown)
		tile_tone_rule(f, m);
	for (const m of shown)
		tile_tone_label(f, m);
}

/* the tilt in dB per octave, at the bottom left, on a plate of the
	background: the spectrum's line does not run through it */
function tile_tone_slope_label(f: t_tone_frame, s: t_stats): void
{
	const c = f.ctx;
	const text = `tilt ${format_num(s.slope)} dB/oct`;
	const y = f.h - 21 * f.dpr;

	c.font = f.deps.surface.font(8);
	c.textAlign = "left";
	c.textBaseline = "top";
	c.fillStyle = f.deps.theme.rgba(f.roles.bg, 0.8);
	c.fillRect(f.dpr, y, c.measureText(text).width + 2 * f.dpr,
		ROW_PX * f.dpr);
	c.fillStyle = f.roles.muted;
	c.fillText(text, 2 * f.dpr, y);
}

/* the plot: the empty frame always, the spectrum once something is heard */
function tile_tone_draw(deps: t_tile_deps): void
{
	/* 1. the frame: clear, the frequency axis, then the pink line and rules */
	const f = tile_tone_frame(deps);

	f.ctx.clearRect(0, 0, f.w, f.h);
	deps.surface.freq_ticks(f.ctx, f.w, f.h);
	tile_tone_grid(f);
	/* 2. nothing heard, or no reference, leaves the empty frame */
	const s = deps.feed.stats();
	const ref = tile_tone_ref(deps.feed.long_term_db());

	if (s === null || !s.heard || !lib_is_finite(ref))
		return;
	/* 3. the spectrum, the tilt, the markers and the slope label */
	tile_tone_spectrum(f, ref);
	tile_tone_tilt(f);
	tile_tone_markers(f, s);
	tile_tone_slope_label(f, s);
}

/* header: brightness and texture words; numbers: centroid, rolloff, flat */
function tile_tone_view(s: t_stats): t_tile_view
{
	const em = s.heard
		? [format_word_bright(s.centroid), format_word_texture(s.flatness)]
		: [];
	const nums = [
		`${format_num(s.centroid, 0)}<i>Hz</i>`,
		`<i>roll</i> ${format_hz(s.rolloff)}`,
		`<i>flat</i> ${format_num(s.flatness, 3)}`,
	];

	return { em, nums, level: 0 };
}

/* the bandwidth unit: "wall" when steep and under 21 kHz, else Hz */
function tile_tone_bw_unit(s: t_stats): string
{
	if (s.steep && s.cutoff < WALL_UNIT_HZ)
		return "<s>wall</s>";
	return "Hz";
}

/* the bass note's frequency, when it is a number */
function tile_tone_bass_unit(s: t_stats): string
{
	if (!lib_is_finite(s.bassHz))
		return "";
	return `${s.bassHz.toFixed(0)} Hz`;
}

/* the numeric face: flatness first, then the markers' values, then bass */
function tile_tone_cells(s: t_stats): t_cell[]
{
	const marked = s.cutoff < CUTOFF_MARK_HZ;

	return [
		face_cell("flatness", format_num(s.flatness, 3), "", 1),
		face_cell("centroid", format_num(s.centroid, 0), "Hz", 0),
		face_cell("rolloff95", format_hz(s.rolloff), "Hz", 0),
		face_cell("tilt", format_num(s.slope), "dB/oct", 0),
		face_cell("bandwidth", format_hz(s.cutoff), tile_tone_bw_unit(s),
			marked ? 0 : 1),
		face_cell("bass", s.bass || "–", tile_tone_bass_unit(s), 2),
	];
}

/* hover text: the level vs pink at the pointer, and the summary numbers */
function tile_tone_readout(deps: t_tile_deps, x: number): string
{
	/* 1. nothing to say without stats */
	const s = deps.feed.stats();

	if (s === null)
		return "";
	/* 2. the frequency and the long-term row under the pointer */
	const lt = deps.feed.long_term_db();
	const frac = x / deps.canvas.width;
	const f = FMIN * Math.exp(frac * LOG_SPAN);
	const r = lib_clamp(Math.floor(frac * ROWS), 0, ROWS - 1);
	const ref = tile_tone_ref(lt);
	/* 3. the text: the level, the tilt, the centroid word and the rolloff */
	return `${format_hz(f)}Hz: ${format_signed(lt[r] - ref)} dB vs pink `
		+ `(flat line) · tilt ${format_num(s.slope)} dB/oct (pink −3) · `
		+ `centroid ${format_num(s.centroid, 0)} Hz`
		+ ` = ${format_word_bright(s.centroid)} `
		+ "(dark <700 · warm <1.4k · balanced <2.8k · bright <4.5k) · "
		+ `95% of energy below ${format_hz(s.rolloff)}Hz`;
}

/* the tone tile the page draws: slow, from the deps the page gives it */
export function tile_tone_make(deps: t_tile_deps): t_tile
{
	return {
		id: "tone",
		speed: "slow",
		draw: () => tile_tone_draw(deps),
		view: (s) => tile_tone_view(s),
		cells: (s) => tile_tone_cells(s),
		readout: (x) => tile_tone_readout(deps, x),
	};
}
