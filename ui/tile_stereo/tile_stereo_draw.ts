// ui/tile_stereo: the picture of the stereo width tile. Side share per radar
// band, coloured by pan, with the mono zone below 120 Hz shaded.
// Moved from hud.ts lines 777-803.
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

/* the empty frame: keep-mono zone, grid, scale words and the axis labels */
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

	/* 2. the scale lines with their words, then the "mono" label */
	ctx.font = surface.font(8);
	ctx.textBaseline = "middle";
	for (const [v, word] of SCALE_LINES)
	{
		const y = stereo_y(v, h, dpr);

		ctx.fillStyle = roles.surface1;
		ctx.fillRect(0, Math.round(y), w, Math.max(1, dpr * 0.5));
		ctx.fillStyle = roles.muted;
		ctx.textAlign = "right";
		ctx.fillText(word, w - 2 * dpr, y - 5 * dpr);
	}
	ctx.textAlign = "left";
	ctx.fillText("mono", 2 * dpr, 7 * dpr);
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

/* the whole-mix side share as an accent line, and its label if shown */
export function stereo_draw_accent(
	deps: t_tile_deps, s: t_stats, w: number, h: number): void
{
	/* 1. the tone tile's side share when it is known, else the stats' */
	const ctx = deps.ctx;
	const surface = deps.surface;
	const roles = deps.theme.roles();
	const dpr = surface.dpr();
	const tone_side = deps.feed.tone_display().side;
	const side = lib_is_finite(tone_side) ? tone_side : s.side;
	const y = stereo_y(side, h, dpr);

	ctx.fillStyle = roles.accent;
	ctx.fillRect(0, Math.round(y), w, Math.max(1, dpr));

	/* 2. the label only where the picture carries its numbers */
	if (!deps.carries_values("stereo"))
		return;
	ctx.font = surface.font(9);
	surface.tag(ctx, {
		txt: `side ${format_num(s.side * 100, 0)}%`,
		x: surface.freq_x(130, w) + 4 * dpr,
		y: y - 7 * dpr,
		col: roles.accent,
		align: "left",
	});
}

/* the whole picture: the empty frame, then the bands once stats say heard */
export function stereo_draw(deps: t_tile_deps): void
{
	/* 1. the empty frame is drawn whether or not anything is heard */
	const w = deps.canvas.width;
	const h = deps.canvas.height;

	stereo_draw_frame(deps, w, h);

	/* 2. nothing heard yet: no bands and no accent line */
	const s = deps.feed.stats();
	if (!s || !s.heard)
		return;
	stereo_draw_bands(deps, w, h);
	stereo_draw_accent(deps, s, w, h);
}
