// ui/tile_stereo: the picture of the stereo width tile. Side share per radar
// band, coloured by pan, with the mono zone below 120 Hz shaded.
import { RADAR_BANDS, RADAR_FLOOR } from "../../shared/index.ts";
import type { t_stats } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import { format_num } from "../format/index.ts";

/* dB: the top of the radar range, a band this loud is full */
const RADAR_CEIL = -6;
/* side share at the top of the plot: 0.6 is "very wide" and above */
const SIDE_TOP = 0.6;
/* the scale lines: side share and their word */
const SCALE_LINES: [number, string][] = [
	[0.15, "narrow"], [0.3, "wide"], [0.5, "very wide"],
];

/* y of a side share on a plot h high; 0 sits at the bottom */
export function stereo_y(side: number, h: number, dpr: number): number
{
	const top = 2 * dpr;
	const bot = h - 10 * dpr;
	const k = lib_clamp(side, 0, SIDE_TOP) / SIDE_TOP;

	return bot - k * (bot - top);
}

/* the empty frame: keep-mono zone, grid and the scale lines */
export function stereo_draw_frame(deps: t_tile_deps, w: number, h: number): void
{
	/* 1. the keep-mono zone under 120 Hz, the frequency ticks */
	const ctx = deps.ctx;
	const surface = deps.surface;
	const roles = deps.theme.roles();
	const dpr = surface.dpr();
	const bot = h - 10 * dpr;

	ctx.clearRect(0, 0, w, h);
	ctx.fillStyle = deps.theme.rgba(roles.fg, 0.05);
	ctx.fillRect(0, 0, surface.freq_x(120, w), bot);
	surface.freq_ticks(ctx, w, h);

	/* 2. the scale lines; their words come after the bars */
	ctx.fillStyle = roles.surface1;
	for (const [v] of SCALE_LINES)
	{
		const y = stereo_y(v, h, dpr);

		ctx.fillRect(0, Math.round(y), w, Math.max(1, dpr * 0.5));
	}
}

/* a word on a plate of the background, just big enough for it */
function stereo_draw_word(
	deps: t_tile_deps, word: string, x: number, y: number): void
{
	/* 1. the plate: the word's width and 2 px around it, y is its middle */
	const ctx = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();
	const tw = ctx.measureText(word).width;
	const left = ctx.textAlign === "right" ? x - tw : x;

	ctx.fillStyle = deps.theme.rgba(roles.bg, 0.8);
	ctx.fillRect(left - 2 * dpr, y - 5 * dpr, tw + 4 * dpr, 10 * dpr);
	/* 2. the word on it */
	ctx.fillStyle = roles.muted;
	ctx.fillText(word, x, y);
}

/* the scale words and "mono", over the bars so a bar never hides them */
export function stereo_draw_words(deps: t_tile_deps, w: number, h: number): void
{
	/* 1. the words of the scale lines, at the right edge above their line */
	const ctx = deps.ctx;
	const dpr = deps.surface.dpr();

	ctx.font = deps.surface.font(8);
	ctx.textBaseline = "middle";
	ctx.textAlign = "right";
	for (const [v, word] of SCALE_LINES)
	{
		const y = stereo_y(v, h, dpr);

		stereo_draw_word(deps, word, w - 2 * dpr, y - 5 * dpr);
	}
	/* 2. the "mono" label at the top left */
	ctx.textAlign = "left";
	stereo_draw_word(deps, "mono", 2 * dpr, 7 * dpr);
}

/* one column per radar band, from its side share down to the floor */
export function stereo_draw_bands(deps: t_tile_deps, w: number, h: number): void
{
	/* 1. the eased radar and the spectrogram gain, read once */
	const ctx = deps.ctx;
	const dpr = deps.surface.dpr();
	const bot = h - 10 * dpr;
	const bw = w / RADAR_BANDS;
	const radar = deps.feed.radar_display();
	const gain = deps.view.spec_gain_db();

	/* 2. each band: level from its dB, colour from where it pans */
	for (let b = 0; b < RADAR_BANDS; b++)
	{
		const lev = lib_clamp((radar.lev[b] + gain - RADAR_FLOOR) /
			(RADAR_CEIL - RADAR_FLOOR), 0, 1);
		if (lev <= 0)
			continue;
		const side = (1 - radar.y[b]) / 2;
		const col = deps.theme.dir_rgb(radar.x[b], Math.max(0.2, radar.y[b]));
		const y = stereo_y(side, h, dpr);

		ctx.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},` +
			`${0.25 + 0.75 * lev})`;
		ctx.fillRect(b * bw, y, Math.max(1, bw - dpr), Math.max(dpr, bot - y));
	}
}

/* y of the whole-mix side share: the tone tile's when known, else the stats' */
function stereo_accent_y(deps: t_tile_deps, s: t_stats, h: number): number
{
	const tone_side = deps.feed.tone_display().side;
	const side = lib_is_finite(tone_side) ? tone_side : s.side;

	return stereo_y(side, h, deps.surface.dpr());
}

/* the whole-mix side share as an accent line */
export function stereo_draw_accent(
	deps: t_tile_deps, s: t_stats, w: number, h: number): void
{
	const y = stereo_accent_y(deps, s, h);

	deps.ctx.fillStyle = deps.theme.roles().accent;
	deps.ctx.fillRect(0, Math.round(y), w, Math.max(1, deps.surface.dpr()));
}

/* the accent line's label, only where the picture carries its numbers */
export function stereo_draw_side_tag(
	deps: t_tile_deps, s: t_stats, w: number, h: number): void
{
	/* 1. nothing to say where the face carries the numbers */
	const surface = deps.surface;
	const dpr = surface.dpr();

	if (!deps.carries_values("stereo"))
		return;
	/* 2. the label on a chip, above the line, right of the mono zone */
	deps.ctx.font = surface.font(9);
	surface.tag(deps.ctx, {
		txt: `side ${format_num(s.side * 100, 0)}%`,
		x: surface.freq_x(130, w) + 4 * dpr,
		y: stereo_accent_y(deps, s, h) - 7 * dpr,
		col: deps.theme.roles().accent,
		align: "left",
	});
}

/* the whole picture: the empty frame, then the bands once stats say heard */
export function stereo_draw(deps: t_tile_deps): void
{
	/* 1. the empty frame is drawn whether or not anything is heard */
	const w = deps.canvas.width;
	const h = deps.canvas.height;
	const s = deps.feed.stats();
	const heard = s !== null && s.heard;

	stereo_draw_frame(deps, w, h);

	/* 2. the bands and the accent line when heard, the words over them */
	if (heard)
	{
		stereo_draw_bands(deps, w, h);
		stereo_draw_accent(deps, s, w, h);
	}
	stereo_draw_words(deps, w, h);
	/* 3. the accent's own label last, on its own chip */
	if (heard)
		stereo_draw_side_tag(deps, s, w, h);
}
