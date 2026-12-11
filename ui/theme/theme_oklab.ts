// ui/theme: sRGB to OKLab and back. OKLab's L is lightness as the eye sees
// it, so equal steps of L read as equal steps of brightness.

/* [L, a, b]: L 0 (black) .. 1 (white); a and b carry the hue and chroma */
export type t_lab = [number, number, number];

/* the search for an in-gamut chroma stops after this many halvings */
const GAMUT_STEPS = 16;

function theme_lin(c: number): number
{
	const v = c / 255;

	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function theme_gamma(v: number): number
{
	const c = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

	return c * 255;
}

/* [r, g, b] 0..255 to OKLab */
export function theme_lab_of(rgb: readonly number[]): t_lab
{
	/* 1. linear light, then the cone responses, cube-rooted */
	const r = theme_lin(rgb[0]);
	const g = theme_lin(rgb[1]);
	const b = theme_lin(rgb[2]);
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

	/* 2. the lightness and the two opponent axes */
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
}

/* OKLab to [r, g, b] 0..255, not clamped: a channel outside 0..255 means
 * the colour is out of the sRGB gamut */
function theme_rgb_raw(lab: t_lab): number[]
{
	/* 1. back to the cone responses, cubed */
	const [L, a, b] = lab;
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;

	/* 2. linear light, then gamma */
	return [
		theme_gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
		theme_gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
		theme_gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
	];
}

function theme_in_gamut(rgb: number[]): boolean
{
	return rgb.every((c) => c >= -0.5 && c <= 255.5);
}

/* OKLab to [r, g, b] 0..255 at the same lightness and hue: when the colour
 * is outside sRGB, its chroma is cut to the most that fits */
export function theme_rgb_of(lab: t_lab): number[]
{
	/* 1. in gamut as it is: done */
	const [L, a, b] = lab;
	const whole = theme_rgb_raw(lab);

	if (theme_in_gamut(whole))
		return whole;
	/* 2. halve the interval of the chroma scale until it is found */
	let lo = 0;
	let hi = 1;

	for (let i = 0; i < GAMUT_STEPS; i++)
	{
		const k = (lo + hi) / 2;

		if (theme_in_gamut(theme_rgb_raw([L, a * k, b * k])))
			lo = k;
		else
			hi = k;
	}
	return theme_rgb_raw([L, a * lo, b * lo]).map(
		(c) => Math.min(255, Math.max(0, c)));
}
