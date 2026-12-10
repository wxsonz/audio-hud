// ui/theme: the heatmap palettes. A stop is [position, r, g, b]; the lookup
// table is 256 steps built from them, as the theme has them or with even
// contrast (lightness climbing in equal steps, the hues kept).
import { lib_clamp } from "../../lib/index.ts";
import { theme_hex } from "./theme_colour.ts";
import { theme_lab_of, theme_rgb_of } from "./theme_oklab.ts";
import type { t_lab } from "./theme_oklab.ts";

export type t_stop = [number, number, number, number];
export type t_palettes = Record<string, t_stop[]>;

/* viridis stays fixed: it is the colour-blind-safe reference */
const VIRIDIS: t_stop[] =
[
	[0, 10, 6, 20], [0.12, 68, 1, 84], [0.35, 59, 82, 139],
	[0.58, 33, 145, 140], [0.8, 94, 201, 98], [1, 253, 231, 37],
];

/* a stop at p of the colour h */
function theme_stop(p: number, h: string): t_stop
{
	const [r, g, b] = theme_hex(h);

	return [p, r, g, b];
}

/* a stop at p, the colour t of the way from a to b */
function theme_mix_stop(p: number, a: string, b: string, t: number): t_stop
{
	const A = theme_hex(a);
	const B = theme_hex(b);
	const m = A.map((v, i) => v + (B[i] - v) * t);

	return [p, m[0], m[1], m[2]];
}

/* every heatmap, built from the theme roles (viridis stays fixed) */
export function theme_palettes_of(roles: Record<string, string>): t_palettes
{
	/* 1. the roles the palettes name */
	const r = roles;

	/* 2. the palettes */
	return {
		theme: [
			theme_stop(0, r.bg), theme_stop(0.22, r.surface2),
			theme_stop(0.42, r.blue), theme_stop(0.62, r.accent),
			theme_stop(0.82, r.yellow), theme_stop(1, r.fg),
		],
		flame: [
			theme_stop(0, r.bg), theme_mix_stop(0.16, r.bg, r.red, 0.35),
			theme_stop(0.38, r.red), theme_stop(0.58, r.orange),
			theme_stop(0.78, r.yellow),
			theme_mix_stop(0.9, r.yellow, r.fg, 0.5),
			theme_stop(1, r.fg),
		],
		magma: [
			theme_stop(0, r.bg), theme_mix_stop(0.25, r.bg, r.magenta, 0.45),
			theme_stop(0.5, r.magenta), theme_stop(0.7, r.red),
			theme_stop(0.86, r.orange), theme_stop(1, r.yellow),
		],
		ice: [
			theme_stop(0, r.bg), theme_mix_stop(0.3, r.bg, r.blue, 0.45),
			theme_stop(0.55, r.blue), theme_stop(0.8, r.cyan),
			theme_stop(1, r.fg),
		],
		viridis: VIRIDIS,
		spectral: [
			theme_stop(0, r.bg), theme_stop(0.15, r.surface2),
			theme_stop(0.3, r.blue), theme_stop(0.45, r.cyan),
			theme_stop(0.6, r.green), theme_stop(0.75, r.yellow),
			theme_stop(0.88, r.orange), theme_stop(1, r.red),
		],
		mono: [theme_stop(0, r.bg), theme_stop(1, r.fg)],
	};
}

/* with even contrast the top is at least this far (OKLab L) from the
 * background: a top colour closer than that is pushed away from it */
const EVEN_MIN_SPAN = 0.5;

/* the palettes whose even top is the end of the scale, not their own top
 * colour: white-hot on a dark theme, near black on a light one (8-bit sRGB
 * shows no step of lightness under about 0.07, so the dark end stops at
 * FULL_DARK_L) */
export const EVEN_FULL_RANGE: readonly string[] = ["flame"];
const FULL_DARK_L = 0.1;

/* how one lookup table is built: as the theme (even false), with even
 * contrast up to the top colour, or with even contrast over the whole scale
 * (full) */
export type t_lut_mode = { even: boolean; full: boolean };

/* the stops of even contrast, in OKLab: each keeps its hue and chroma, and
 * its lightness is set on the straight line from the first stop (the
 * background) to the top, so every step of the table reads as the same
 * step of brightness, on a dark theme or a light one. The top is as bright
 * as the brightest stop (darkest on a light theme), so the palette never
 * ends dimmer than the theme's own colours */
export function theme_even_stops(stops: t_stop[], full: boolean): t_lab[]
{
	/* 1. the two ends: the top is the brightest stop on a dark background,
	 * the darkest on a light one; full runs to the end of the scale; a top
	 * too near the background moves away from it */
	const labs = stops.map(([, r, g, b]) => theme_lab_of([r, g, b]));
	const lo = labs[0][0];
	const dark = lo < 0.5;
	const ls = labs.map(([L]) => L);
	let hi = dark ? Math.max(...ls) : Math.min(...ls);

	if (full)
		hi = dark ? 1 : FULL_DARK_L;
	else if (Math.abs(hi - lo) < EVEN_MIN_SPAN)
	{
		hi = dark
			? Math.min(1, lo + EVEN_MIN_SPAN)
			: Math.max(0, lo - EVEN_MIN_SPAN);
	}
	/* 2. every stop on the line between them, at its position */
	return labs.map(([, a, b], k): t_lab =>
		[lo + (hi - lo) * stops[k][0], a, b]);
}

/* the pair of stops that holds position t, and how far between them */
function theme_lut_pair(stops: t_stop[], t: number): [number, number]
{
	let k = 0;

	while (k < stops.length - 2 && t > stops[k + 1][0])
		k++;
	const u = lib_clamp((t - stops[k][0]) / (stops[k + 1][0] - stops[k][0]),
		0, 1);

	return [k, u];
}

/* 256 steps of r, g, b along the stops, written into lut in place; even:
 * with even contrast (theme_even_stops, mixed in OKLab), else the stops as
 * they are, mixed in sRGB */
export function theme_build_lut(
	stops: t_stop[], lut: Uint8ClampedArray, mode: t_lut_mode): void
{
	/* 1. the stops of even contrast, when asked */
	const even = mode.even;
	const labs = even ? theme_even_stops(stops, mode.full) : [];

	for (let i = 0; i < 256; i++)
	{
		/* 2. the stop pair that holds this step */
		const [k, u] = theme_lut_pair(stops, i / 255);

		/* 3. the mix between them */
		if (even)
		{
			const A = labs[k];
			const B = labs[k + 1];
			const rgb = theme_rgb_of([
				A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u,
				A[2] + (B[2] - A[2]) * u,
			]);

			lut.set(rgb, i * 3);
			continue;
		}
		const [, r0, g0, b0] = stops[k];
		const [, r1, g1, b1] = stops[k + 1];

		lut[i * 3] = r0 + (r1 - r0) * u;
		lut[i * 3 + 1] = g0 + (g1 - g0) * u;
		lut[i * 3 + 2] = b0 + (b1 - b0) * u;
	}
}
