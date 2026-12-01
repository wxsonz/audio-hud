// ui/theme: the colour helpers. Pure: hex text to numbers, and the colour of
// a direction or a frequency. Moved from hud.ts lines 40-47 and 75-100.
import { lib_clamp } from "../../lib/index.ts";

/* the role colours the direction and frequency maps read, as [r, g, b] */
export type t_colours =
{
	left: number[];
	right: number[];
	front: number[];
	back: number[];
	dim: number[];
	bg: number[];
	lo: number[];
	mid: number[];
	hi: number[];
};

/* "#rrggbb" to [r, g, b]; a bad digit reads as 0, as before */
export function theme_hex(h: string): number[]
{
	const v = (h || "#000000").replace("#", "");

	return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
}

export function theme_rgba(h: string, a: number): string
{
	const [r, g, b] = theme_hex(h);

	return `rgba(${r},${g},${b},${a})`;
}

/* the colours of the maps, from the roles (cyan falls back to blue) */
export function theme_colours_of(roles: Record<string, string>): t_colours
{
	return {
		left: theme_hex(roles.blue),
		right: theme_hex(roles.magenta),
		front: theme_hex(roles.fg),
		back: theme_hex(roles.green),
		dim: theme_hex(roles.muted),
		bg: theme_hex(roles.bg),
		lo: theme_hex(roles.red),
		mid: theme_hex(roles.yellow),
		hi: theme_hex(roles.cyan || roles.blue),
	};
}

/* colour of a direction (x balance, y phase): the side it leans to, faded
toward the dim colour as the focus falls; writes into out and returns it */
export function theme_dir_rgb(
	c: t_colours, out: Float64Array, x: number, y: number): Float64Array
{
	/* 1. the two sides and their weights */
	const wx = Math.abs(x);
	const wy = Math.abs(y);
	const s = wx + wy + 1e-9;
	const a = x < 0 ? c.left : c.right;
	const b = y >= 0 ? c.front : c.back;
	const focus = Math.min(1, Math.hypot(x, y));

	/* 2. mix the sides, then fade toward dim */
	for (let i = 0; i < 3; i++)
		out[i] = ((a[i] * wx + b[i] * wy) / s) * focus + c.dim[i] * (1 - focus);
	return out;
}

/* 0 lows (red) .. 0.5 mids (yellow) .. 1 highs (cyan); writes into out */
export function theme_freq_rgb(
	c: t_colours, out: Float64Array, t: number): Float64Array
{
	/* 1. pick the half of the scale and where in it we are */
	const u = lib_clamp(t, 0, 1);
	const low = u < 0.5;
	const a = low ? c.lo : c.mid;
	const b = low ? c.mid : c.hi;
	const k = low ? u * 2 : (u - 0.5) * 2;

	/* 2. the mix */
	for (let i = 0; i < 3; i++)
		out[i] = a[i] + (b[i] - a[i]) * k;
	return out;
}
