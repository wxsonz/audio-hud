// ui/surface: the device pixel ratio, the font, canvas fitting and the small
// drawing helpers every tile shares. Moved from hud.ts (see CONTRACT.md).
import type
{
	t_surface_view, t_tag, t_theme_view,
} from "../../shared/ui_context.ts";
import { FMIN, LOG_SPAN } from "../../shared/index.ts";

export type t_surface_deps =
{
	device_pixel_ratio: () => number;
	theme: t_theme_view;
};

export type t_surface = t_surface_view & { update: () => boolean };

/* the ratio in use, the last one read, and the theme the chips are drawn in */
type t_surface_state =
{
	dpr: number;
	last_read: number;
	theme: t_theme_view;
};

/* the face of the Spotify theme (~/_dot/spicetify-theme) and the terminal;
	keep in sync with --font in index.html */
const FONT_FACE =
	'"JetBrainsMono Nerd Font Mono", "JetBrainsMono NFM", "JetBrains Mono", '
	+ "ui-monospace, monospace";

/* the frequencies labelled on the tone and stereo plots */
const FREQ_TICKS: [number, string][] = [
	[100, "100"], [1000, "1k"], [10000, "10k"],
];

/* a missing or zero ratio reads as 1, as the old layout did */
function surface_read_ratio(read: () => number): number
{
	return read() || 1;
}

/* re-read the ratio; true when it differs from the last one read */
function surface_update(s: t_surface_state, read: () => number): boolean
{
	const next = surface_read_ratio(read);
	const changed = next !== s.last_read;

	s.dpr = next;
	s.last_read = next;
	return changed;
}

function surface_font(s: t_surface_state, px: number): string
{
	return `${px * s.dpr}px ${FONT_FACE}`;
}

/* size the bitmap to its css box in device pixels; true if it changed,
	which also clears it */
function surface_fit(s: t_surface_state, canvas: HTMLCanvasElement): boolean
{
	const w = Math.max(1, Math.round(canvas.clientWidth * s.dpr));
	const h = Math.max(1, Math.round(canvas.clientHeight * s.dpr));

	if (canvas.width === w && canvas.height === h)
		return false;
	canvas.width = w;
	canvas.height = h;
	return true;
}

/* x of a frequency on a log axis w wide, FMIN at the left */
function surface_freq_x(f: number, w: number): number
{
	return (Math.log(f / FMIN) / LOG_SPAN) * w;
}

/* y of a frequency on a log axis h high, FMIN at the bottom */
function surface_log_row(f: number, h: number): number
{
	return (1 - Math.log(f / FMIN) / LOG_SPAN) * (h - 1);
}

/* left edge of the chip: x is the right, centre or left edge of the text */
function surface_chip_left(x: number, w: number, align: CanvasTextAlign): number
{
	if (align === "right")
		return x - w;
	if (align === "center")
		return x - w / 2;
	return x;
}

/* a label on a chip of the theme's bg at 0.8 alpha, behind the text */
function surface_tag(
	s: t_surface_state, ctx: CanvasRenderingContext2D, label: t_tag): void
{
	/* 1. the chip, sized from the text */
	const { txt, x, y, col, align } = label;
	const w = ctx.measureText(txt).width;
	const bx = surface_chip_left(x, w, align);
	const chip = s.theme.rgba(s.theme.roles().bg, 0.8);

	ctx.fillStyle = chip;
	ctx.fillRect(bx - 2 * s.dpr, y - 6 * s.dpr, w + 4 * s.dpr, 12 * s.dpr);
	/* 2. the text on top of it */
	ctx.fillStyle = col;
	ctx.textAlign = align;
	ctx.textBaseline = "middle";
	ctx.fillText(txt, x, y);
}

/* the shared frequency axis: a thin rule and a label at each tick */
function surface_freq_ticks(
	s: t_surface_state, ctx: CanvasRenderingContext2D,
	w: number, h: number): void
{
	/* 1. the axis style, then one tick per frequency */
	const roles = s.theme.roles();

	ctx.font = surface_font(s, 8);
	ctx.fillStyle = roles.muted;
	ctx.textBaseline = "bottom";
	ctx.textAlign = "center";
	for (const [f, label] of FREQ_TICKS)
	{
		const x = surface_freq_x(f, w);

		ctx.fillStyle = roles.surface1;
		const rule_w = Math.max(1, s.dpr * 0.5);

		ctx.fillRect(Math.round(x), 0, rule_w, h - 9 * s.dpr);
		ctx.fillStyle = roles.muted;
		ctx.fillText(label, x, h);
	}
}

export function surface_create(deps: t_surface_deps): t_surface
{
	/* 1. the state: the ratio is read now, so dpr() is right before any
	   update(); last_read starts at 0 so the first update() reports a change,
	   as the old layout's first pass did (lastDpr = 0) */
	const s: t_surface_state = {
		dpr: surface_read_ratio(deps.device_pixel_ratio),
		last_read: 0,
		theme: deps.theme,
	};

	/* 2. the view: every method reads the one state above */
	return {
		update: () => surface_update(s, deps.device_pixel_ratio),
		dpr: () => s.dpr,
		font: (px) => surface_font(s, px),
		fit: (canvas) => surface_fit(s, canvas),
		tag: (ctx, label) => surface_tag(s, ctx, label),
		freq_ticks: (ctx, w, h) => surface_freq_ticks(s, ctx, w, h),
		freq_x: surface_freq_x,
		log_row: surface_log_row,
	};
}
