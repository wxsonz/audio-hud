// ui/radar: the left-right map, the radar's second picture. Each band is a
// dash at its pitch (up) and its balance (across); the more a band is out
// of phase, the wider its dash. Contract: CONTRACT.md.
import { FMIN, LOG_SPAN, RADAR_BANDS } from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";

/* a rectangle of the canvas, device pixels */
export type t_map_rect = { x: number; y: number; w: number; h: number };

/* the plot inside the map's rectangle: left and right are hard left and
 * hard right, the bottom is FMIN, the top FMAX */
export type t_map_plot =
{
	left: number;
	right: number;
	top: number;
	bottom: number;
};

/* one band as the map shows it: balance -1..1, phase -1..1, level 0..1 */
export type t_map_band = { x: number; y: number; frac: number };

/* the frequencies named at the left of the map */
const TICKS: readonly [number, string][] = [
	[100, "100"], [1000, "1k"], [10000, "10k"],
];
/* room in css px: beside the plot, above it (the L and R row), under it */
const PAD_SIDE = 6;
const PAD_TOP = 12;
const PAD_BOTTOM = 4;
/* a band in phase is a dash this share of the plot wide, at least */
const DASH_MIN = 0.03;
/* a band under this share of the level scale is not drawn */
const FRAC_MIN = 0.04;

export function radar_map_plot(m: t_map_rect, dpr: number): t_map_plot
{
	return {
		left: m.x + PAD_SIDE * dpr,
		right: m.x + m.w - PAD_SIDE * dpr,
		top: m.y + PAD_TOP * dpr,
		bottom: m.y + m.h - PAD_BOTTOM * dpr,
	};
}

/* x of a balance: -1 hard left, 0 the middle, +1 hard right */
export function radar_map_x(p: t_map_plot, balance: number): number
{
	const t = (lib_clamp(balance, -1, 1) + 1) / 2;

	return p.left + t * (p.right - p.left);
}

/* y of the middle of band b: band 0 at the bottom */
export function radar_map_y(p: t_map_plot, b: number): number
{
	return p.bottom - ((b + 0.5) / RADAR_BANDS) * (p.bottom - p.top);
}

/* the band whose row holds y, or -1 outside the plot */
export function radar_map_band_at(p: t_map_plot, x: number, y: number): number
{
	if (x < p.left || x > p.right || y < p.top || y > p.bottom)
		return -1;
	const t = (p.bottom - y) / (p.bottom - p.top);

	return lib_clamp(Math.floor(t * RADAR_BANDS), 0, RADAR_BANDS - 1);
}

/* half the width of a band's dash, as a share of the plot: a band in
 * phase (y = 1) is a point of sound, one without phase (0) fills half the
 * stage, one out of phase (-1) has no place and takes all of it */
export function radar_map_spread(phase: number): number
{
	return Math.max(DASH_MIN, (1 - lib_clamp(phase, -1, 1)) / 2) / 2;
}

/* The dash of one band: [x, y, w, h] and its alpha, or null when the band
 * is too quiet to draw. A wide dash is fainter: the same sound over more
 * room. */
export function radar_map_dash(
	p: t_map_plot, b: number, band: t_map_band):
	{ box: [number, number, number, number]; alpha: number } | null
{
	/* 1. too quiet: nothing; else its ends, kept inside the plot */
	if (band.frac < FRAC_MIN)
		return null;
	const half = radar_map_spread(band.y) * (p.right - p.left);
	const cx = radar_map_x(p, band.x);
	const x0 = Math.max(p.left, cx - half);
	const x1 = Math.min(p.right, cx + half);
	/* 2. its height, a little under its row, and its alpha */
	const row = (p.bottom - p.top) / RADAR_BANDS;
	const h = Math.max(1, row * 0.8);
	const wide = radar_map_spread(band.y) * 2;

	return {
		box: [x0, radar_map_y(p, b) - h / 2, x1 - x0, h],
		alpha: band.frac * (1 - 0.6 * wide),
	};
}

/* The dash of a band out of phase, cut into dots: it has no place between
 * the speakers, and a broken line says so in any palette (red is the
 * colour of the lows in most of them). `dot` is the dot and the gap. */
export function radar_map_dots(
	box: [number, number, number, number], dot: number):
	[number, number, number, number][]
{
	const out: [number, number, number, number][] = [];
	const [x, y, w, h] = box;

	for (let at = x; at < x + w; at += 2 * dot)
		out.push([at, y, Math.min(dot, x + w - at), h]);
	return out;
}

/* what the background needs from the page */
export type t_map_look =
{
	dpr: number;
	rule: string;
	strong: string;
	text: string;
};

/* The background of the map: the middle line, the two edges, a rule and a
 * name per tick frequency, L and R over the plot. */
export function radar_map_bg(
	c: CanvasRenderingContext2D, p: t_map_plot, look: t_map_look): void
{
	/* 1. the edges and the middle */
	const { dpr } = look;
	const mid = radar_map_x(p, 0);

	c.fillStyle = look.rule;
	c.fillRect(p.left, p.top, dpr, p.bottom - p.top);
	c.fillRect(p.right - dpr, p.top, dpr, p.bottom - p.top);
	c.fillStyle = look.strong;
	c.fillRect(Math.round(mid), p.top, dpr, p.bottom - p.top);
	/* 2. the tick frequencies: a rule, and the name at the left */
	c.textBaseline = "bottom";
	c.textAlign = "left";
	for (const [hz, name] of TICKS)
	{
		const t = Math.log(hz / FMIN) / LOG_SPAN;
		const y = Math.round(p.bottom - t * (p.bottom - p.top));

		c.fillStyle = look.rule;
		c.fillRect(p.left, y, p.right - p.left, dpr);
		c.fillStyle = look.text;
		c.fillText(name, p.left + 3 * dpr, y - dpr);
	}
	/* 3. the sides, over the plot */
	c.textBaseline = "middle";
	c.fillStyle = look.text;
	c.fillText("L", p.left, p.top - (PAD_TOP / 2) * dpr);
	c.textAlign = "center";
	c.fillText("left · right by pitch", mid, p.top - (PAD_TOP / 2) * dpr);
	c.textAlign = "right";
	c.fillText("R", p.right, p.top - (PAD_TOP / 2) * dpr);
}
