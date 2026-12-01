// ui/theme: the heatmap palettes. A stop is [position, r, g, b]; the lookup
// table is 256 steps built from them. Moved from hud.ts lines 53-63, 85-101.
import { lib_clamp } from "../../lib/index.ts";
import { theme_hex } from "./theme_colour.ts";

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

/* 256 steps of r, g, b along the stops, written into lut in place */
export function theme_build_lut(stops: t_stop[], lut: Uint8ClampedArray): void
{
	for (let i = 0; i < 256; i++)
	{
		/* 1. the stop pair that holds this step */
		const t = i / 255;
		let k = 0;

		while (k < stops.length - 2 && t > stops[k + 1][0])
			k++;
		const [t0, r0, g0, b0] = stops[k];
		const [t1, r1, g1, b1] = stops[k + 1];

		/* 2. the mix between them */
		const u = lib_clamp((t - t0) / (t1 - t0), 0, 1);
		lut[i * 3] = r0 + (r1 - r0) * u;
		lut[i * 3 + 1] = g0 + (g1 - g0) * u;
		lut[i * 3 + 2] = b0 + (b1 - b0) * u;
	}
}
