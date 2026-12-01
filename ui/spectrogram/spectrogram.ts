// ui/spectrogram: the column history and the scrolling heatmap canvas.
// Moved from hud.ts lines 6-9, 256-265, 437-493 and 1438-1446.
import type { t_cols, t_drawer } from "../../shared/index.ts";
import { FMIN, HOP, LOG_SPAN, RATE, ROWS } from "../../shared/index.ts";
import type {
	t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";
import { theory_note_of } from "../../dsp/theory/index.ts";
import {
	format_hz, format_num, format_signed,
} from "../format/index.ts";
import {
	HCOLS, SILENT_DB, spectrogram_build_rows, spectrogram_paint_axis,
	spectrogram_paint_cols, spectrogram_state_create,
} from "./spectrogram_paint.ts";
import type { t_spec_state } from "./spectrogram_paint.ts";

export type t_spectrogram_deps =
{
	canvas: HTMLCanvasElement;
	axis_canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	view: t_view_view;
};

export type t_spectrogram = t_drawer &
{
	add_columns: (cols: t_cols) => void;
	add_gap: (n: number) => void;
	resize: () => void;
	redraw: () => void;
	draw_axis: () => void;
};

/* seconds per column: one column is one hop */
const COL_S = HOP / RATE;

/* append cols.n columns from the batch, the newest at the head */
function spectrogram_add_columns(s: t_spec_state, cols: t_cols): void
{
	/* 1. each column is copied into the ring at the head */
	for (let j = 0; j < cols.n; j++)
	{
		const o = (s.head % HCOLS) * ROWS;

		s.db.set(cols.db.subarray(j * ROWS, (j + 1) * ROWS), o);
		s.dx.set(cols.dx.subarray(j * ROWS, (j + 1) * ROWS), o);
		s.dy.set(cols.dy.subarray(j * ROWS, (j + 1) * ROWS), o);
		s.head++;
	}

	/* 2. they are new until the next draw paints them */
	s.pending += cols.n;
}

/* append n silent columns, the skipped hops of a jump; at most one ring */
function spectrogram_add_gap(s: t_spec_state, n: number): void
{
	/* 1. the gap, capped at the ring: more would only overwrite itself */
	const k = Math.max(0, Math.min(n, HCOLS));

	for (let j = 0; j < k; j++)
	{
		const o = (s.head % HCOLS) * ROWS;

		s.db.fill(SILENT_DB, o, o + ROWS);
		s.dx.fill(0, o, o + ROWS);
		s.dy.fill(0, o, o + ROWS);
		s.head++;
	}

	/* 2. the gap is painted like any new column */
	s.pending += k;
}

/* repaint the whole canvas from the history, newest at the right edge */
function spectrogram_repaint(s: t_spec_state, d: t_spectrogram_deps): void
{
	const img = d.ctx.createImageData(s.w, s.h);

	spectrogram_paint_cols(s, d, img, s.head - s.w);
	d.ctx.putImageData(img, 0, 0);
	s.pending = 0;
}

/* the canvas took a new size: rebuild its row tables and repaint it all */
function spectrogram_resize(s: t_spec_state, d: t_spectrogram_deps): void
{
	s.w = d.canvas.width;
	s.h = d.canvas.height;
	spectrogram_build_rows(s);
	spectrogram_repaint(s, d);
}

/* scroll the picture left by the pending columns and paint only those */
function spectrogram_draw(s: t_spec_state, d: t_spectrogram_deps): void
{
	/* 1. nothing new, or the view is paused: the picture holds */
	if (s.pending === 0 || d.view.paused())
		return;

	/* 2. as many new columns as the canvas is wide: repaint all of it */
	if (s.pending >= s.w)
	{
		spectrogram_repaint(s, d);
		return;
	}

	/* 3. shift the picture left, then paint the new columns at the right */
	const n = s.pending;

	d.ctx.drawImage(d.canvas, -n, 0);
	const img = d.ctx.createImageData(n, s.h);

	spectrogram_paint_cols(s, d, img, s.head - n);
	d.ctx.putImageData(img, s.w - n, 0);
	s.pending = 0;
}

/* the hover text for a canvas pixel: frequency, note, level and age */
function spectrogram_readout(
	s: t_spec_state, d: t_spectrogram_deps, x: number, y: number): string
{
	/* 1. outside the picture: nothing to say */
	if (x < 0 || y < 0 || x >= s.w || y >= s.h)
		return "";

	/* 2. the column under the pointer, and the frequency of the row */
	const back = Math.floor(s.w - 1 - x);
	const col = s.head - 1 - back;
	const f = FMIN * Math.exp(LOG_SPAN * (1 - (y + 0.5) / s.h));
	const [note, cents] = theory_note_of(f);
	const tilt = d.view.tilt();

	/* 3. the loudest row of that pixel, in the units the picture shows */
	let v = SILENT_DB;

	if (col >= 0 && col >= s.head - HCOLS)
	{
		const base = (col % HCOLS) * ROWS;

		for (let rr = s.y_lo[y]; rr <= s.y_hi[y]; rr++)
			v = Math.max(v, s.db[base + rr]);
	}
	v += tilt ? 0 : s.y_tilt[y];

	const where = tilt ? " (per 1/26 oct, pink-flat)" : " (per Hz)";

	return `${format_hz(f)}Hz · ${note} ${format_signed(cents, 0)}¢ · `
		+ `${format_num(v)} dB${where} · ${(back * COL_S).toFixed(1)} s ago`;
}

/* the spectrogram: its history ring and the picture drawn from it */
export function spectrogram_create(deps: t_spectrogram_deps): t_spectrogram
{
	/* 1. the ring and its row tables, both owned by this object */
	const s = spectrogram_state_create();

	/* 2. the drawer, with the requests the page makes of it */
	return {
		id: "spec",
		speed: "fast",
		draw: () => spectrogram_draw(s, deps),
		readout: (x, y) => spectrogram_readout(s, deps, x, y),
		add_columns: (cols) => spectrogram_add_columns(s, cols),
		add_gap: (n) => spectrogram_add_gap(s, n),
		resize: () => spectrogram_resize(s, deps),
		redraw: () => spectrogram_repaint(s, deps),
		draw_axis: () => spectrogram_paint_axis(
			deps.axis_canvas, deps.surface, deps.theme),
	};
}
