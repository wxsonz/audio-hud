// ui/spectrogram: the history ring's state, the row tables and the pixels.
// Moved from hud.ts lines 173-176, 419-426, 437-458 and 476-493.
import type {
	t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";
import { FMIN, LOG_SPAN, ROWS } from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";

/* spectrogram history in columns (~44 s at 512-frame hops) */
export const HCOLS = 4096;
/* a silent row, and the dB span the palette covers */
export const SILENT_DB = -300;
const SPEC_FLOOR = -90;
const SPEC_RANGE = 84;
/* axis lines and their labels, in Hz */
const AXIS_LABS: [number, string][] = [
	[50, "50"], [100, "100"], [200, "200"], [500, "500"], [1000, "1k"],
	[2000, "2k"], [5000, "5k"], [10000, "10k"],
];
/* a label closer than this (css px) to the last drawn one is skipped */
const AXIS_GAP_CSS = 12;

/* the ring and the row tables: db and direction per row, per column */
export type t_spec_state =
{
	db: Float32Array;
	dx: Int8Array;
	dy: Int8Array;
	/* columns written so far; the newest is head - 1 */
	head: number;
	/* columns not yet painted */
	pending: number;
	/* canvas size in device px */
	w: number;
	h: number;
	/* per pixel row: the first and last log row it covers, and the tilt */
	y_lo: Int16Array;
	y_hi: Int16Array;
	y_tilt: Float32Array;
};

/* what painting reads: the palette and the view choices */
export type t_paint_deps =
{
	theme: t_theme_view;
	view: t_view_view;
};

/* a state of 1 x 1 px with empty history; the page sizes it at once */
export function spectrogram_state_create(): t_spec_state
{
	/* 1. the ring, silent from the start */
	const s: t_spec_state = {
		db: new Float32Array(HCOLS * ROWS).fill(SILENT_DB),
		dx: new Int8Array(HCOLS * ROWS),
		dy: new Int8Array(HCOLS * ROWS),
		head: 0,
		pending: 0,
		w: 1,
		h: 1,
		y_lo: new Int16Array(0),
		y_hi: new Int16Array(0),
		y_tilt: new Float32Array(0),
	};

	/* 2. the row tables for the size above */
	spectrogram_build_rows(s);
	return s;
}

/* the log rows each pixel row covers (row 0 = 20 Hz at the bottom) */
export function spectrogram_build_rows(s: t_spec_state): void
{
	/* 1. one table per pixel row, sized to the canvas */
	s.y_lo = new Int16Array(s.h);
	s.y_hi = new Int16Array(s.h);
	s.y_tilt = new Float32Array(s.h);

	/* 2. the rows of each pixel row, and its tilt in dB */
	for (let y = 0; y < s.h; y++)
	{
		const top = ROWS * (1 - y / s.h);
		const bot = ROWS * (1 - (y + 1) / s.h);
		s.y_lo[y] = lib_clamp(Math.floor(bot), 0, ROWS - 1);
		s.y_hi[y] = lib_clamp(Math.ceil(top) - 1, s.y_lo[y], ROWS - 1);
		const fc = FMIN * Math.exp(LOG_SPAN * (1 - (y + 0.5) / s.h));
		/* tilt off: per-Hz density (white-flat) instead of pink-flat rows */
		s.y_tilt[y] = -10 * Math.log10(fc / 1000);
	}
}

/* what one pixel's colour needs: the palette and the direction colour */
type t_pixel_src =
{
	stereo: boolean;
	bg: readonly number[];
	lut: Uint8ClampedArray;
	c: ArrayLike<number>;
};

/* the row of pixel row y in the column at base that is loudest */
function spectrogram_loudest_row(
	s: t_spec_state, base: number, y: number): number
{
	/* 1. the first row of the pixel is the start; ties keep the earlier row */
	let best = s.y_lo[y];
	let best_db = s.db[base + best];

	/* 2. any later row strictly louder takes over */
	for (let r = s.y_lo[y] + 1; r <= s.y_hi[y]; r++)
	{
		if (s.db[base + r] > best_db)
		{
			best = r;
			best_db = s.db[base + r];
		}
	}
	return best;
}

/* the colour of a pixel: stereo fades the direction colour in by level */
function spectrogram_put_pixel(
	px: Uint8ClampedArray, o: number, t: number, src: t_pixel_src): void
{
	/* 1. stereo: the direction colour, faded in from the background */
	if (src.stereo)
	{
		const g = t ** 1.4;

		for (let i = 0; i < 3; i++)
			px[o + i] = src.bg[i] + (src.c[i] - src.bg[i]) * g;
		return;
	}

	/* 2. any other palette: one of the 256 LUT entries */
	const i = ((t * 255) | 0) * 3;

	px[o] = src.lut[i];
	px[o + 1] = src.lut[i + 1];
	px[o + 2] = src.lut[i + 2];
}

/* paint img.width columns from history column first_col, left to right */
export function spectrogram_paint_cols(
	s: t_spec_state, d: t_paint_deps, img: ImageData, first_col: number): void
{
	/* 1. the palette and the view choices, read once for the whole batch */
	const px = img.data;
	const w = img.width;
	const tilt = d.view.tilt();
	const gain = d.view.spec_gain_db();
	const bg = d.theme.rgb("bg");
	const src: t_pixel_src = {
		stereo: d.theme.palette_name() === "stereo",
		bg,
		lut: d.theme.lut(),
		c: bg,
	};

	/* 2. each column: history, or background when it is older or future */
	for (let j = 0; j < w; j++)
	{
		const col = first_col + j;
		const have = col >= 0 && col >= s.head - HCOLS && col < s.head;
		const base = (((col % HCOLS) + HCOLS) % HCOLS) * ROWS;

		/* 3. each pixel row of the column */
		for (let y = 0; y < s.h; y++)
		{
			const o = (y * w + j) * 4;

			if (!have)
			{
				px[o] = bg[0];
				px[o + 1] = bg[1];
				px[o + 2] = bg[2];
				px[o + 3] = 255;
				continue;
			}

			/* 4. the loudest row of the pixel, not under the silent level */
			const rb = spectrogram_loudest_row(s, base, y);
			const top_db = Math.max(SILENT_DB, s.db[base + rb]);
			const v = top_db + ((tilt ? 0 : s.y_tilt[y]) + gain);
			const t = lib_clamp((v - SPEC_FLOOR) / SPEC_RANGE, 0, 1);

			/* 5. the colour, from the direction of that row if stereo */
			if (src.stereo)
			{
				src.c = d.theme.dir_rgb(
					s.dx[base + rb] / 127, s.dy[base + rb] / 127);
			}
			spectrogram_put_pixel(px, o, t, src);
			px[o + 3] = 255;
		}
	}
}

/* the frequency axis: lines and chips at the labelled frequencies */
export function spectrogram_paint_axis(
	canvas: HTMLCanvasElement,
	surface: t_surface_view,
	theme: t_theme_view,
): void
{
	/* 1. a clear canvas and the label font */
	const c = canvas.getContext("2d")!;
	const dpr = surface.dpr();
	const roles = theme.roles();

	c.clearRect(0, 0, canvas.width, canvas.height);
	c.font = surface.font(10);
	c.textBaseline = "middle";

	/* 2. each label: its line, then its chip and text unless too close */
	let last_y = -1e9;
	for (const [f, lab] of AXIS_LABS)
	{
		const y = surface.log_row(f, canvas.height);

		c.fillStyle = theme.rgba(roles.fg, 0.08);
		c.fillRect(
			0, Math.round(y), canvas.width, Math.max(1, dpr * 0.5));
		if (Math.abs(y - last_y) < AXIS_GAP_CSS * dpr)
			continue;
		last_y = y;
		c.fillStyle = theme.rgba(roles.bg, 0.7);
		c.fillRect(
			2 * dpr, y - 6 * dpr, (lab.length * 6.5 + 6) * dpr, 12 * dpr);
		c.fillStyle = theme.rgba(roles.fg, 0.85);
		c.fillText(lab, 5 * dpr, y);
	}
}
