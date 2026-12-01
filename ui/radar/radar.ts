// ui/radar: the stereo radar. Each band is an arc at its direction and level;
// the trail fades between frames. Moved from hud.ts lines 495-545 and
// 1447-1459. Contract: CONTRACT.md.
import type { t_drawer } from "../../shared/index.ts";
import {
	FMIN, LOG_SPAN, RADAR_BANDS, RADAR_FLOOR,
} from "../../shared/index.ts";
import type {
	t_feed_view, t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";
import { lib_clamp, lib_ease } from "../../lib/index.ts";
import { format_hz, format_num, format_signed } from "../format/index.ts";

export type t_radar_deps =
{
	canvas: HTMLCanvasElement;
	bg_canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	feed: t_feed_view;
	view: t_view_view;
};

export type t_radar_ui = t_drawer & { resize: () => void };

/* the state: both canvases, their contexts and the views read each frame */
type t_radar_state =
{
	canvas: HTMLCanvasElement;
	bg_canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	bg_ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	feed: t_feed_view;
	view: t_view_view;
};

/* the square in device pixels: centre, outer radius, and whether it is small */
type t_geom =
{
	size: number;
	cx: number;
	cy: number;
	r: number;
	small: boolean;
};

/* where one band is drawn: radius, centre angle and half-width of the arc */
type t_arc = { r: number; th: number; spread: number };

/* dB at the outer ring; the floor is RADAR_FLOOR at the centre */
const R_CEIL = -6;
/* the rings drawn, in dB */
const RING_DB = [-54, -42, -30, -18, -6];
/* 8 spokes, pi / 4 apart */
const SPOKES = 8;
/* hover reach around an arc, in css px */
const READOUT_REACH_CSS = 14;
const EXPLAIN = "radar · angle = where a band sits (front = mono, sides = "
	+ "panned, back = out of phase) · radius = level";

/* a square below 260 css px loses the ring labels and shortens the labels */
function radar_geom(size: number, dpr: number): t_geom
{
	const small = size < 260 * dpr;
	const margin = (small ? 16 : 30) * dpr;

	return { size, cx: size / 2, cy: size / 2, r: size / 2 - margin, small };
}

function radar_geom_of(s: t_radar_state): t_geom
{
	return radar_geom(s.canvas.width, s.surface.dpr());
}

/* 0 at the floor, 1 at the outer ring: the radius of a level in dB */
function radar_frac(db: number): number
{
	return lib_clamp((db - RADAR_FLOOR) / (R_CEIL - RADAR_FLOOR), 0, 1);
}

/* the centre frequency of band b on the log scale */
function radar_band_hz(b: number): number
{
	return FMIN * Math.exp((LOG_SPAN * (b + 0.5)) / RADAR_BANDS);
}

/* radius from the band's level, angle from its direction; the more centred
	the band, the wider its arc */
function radar_arc(s: t_radar_state, b: number): t_arc
{
	/* 1. the band's raw direction and level, and the gain in dB */
	const rad = s.feed.radar();
	const geom = radar_geom_of(s);
	const gain = s.view.spec_gain_db();
	const x = rad.x[b];
	const y = rad.y[b];

	/* 2. the arc itself */
	const r = radar_frac(rad.lev[b] + gain) * geom.r;
	const th = Math.atan2(x, y);
	const focus = Math.min(1, Math.hypot(x, y));

	return { r, th, spread: Math.max(0.05, (1 - focus) * Math.PI) };
}

/* stereo palette: the colour of the band's direction; else its frequency
	colour from the theme */
function radar_stroke(
	s: t_radar_state, b: number, stereo: boolean, band_cols: string[]): string
{
	if (!stereo)
		return band_cols[b];
	const rad = s.feed.radar();
	const col = s.theme.dir_rgb(rad.x[b], rad.y[b]);

	return `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
}

/* one arc per band whose radius is above 1 px */
function radar_arcs(s: t_radar_state): void
{
	/* 1. the palette and the band colours, read once for the frame */
	const geom = radar_geom_of(s);
	const stereo = s.theme.palette_name() === "stereo";
	const band_cols = s.theme.band_colors();

	/* 2. each band in its colour */
	for (let b = 0; b < RADAR_BANDS; b++)
	{
		const { r, th, spread } = radar_arc(s, b);

		if (r < 1)
			continue;
		const a0 = th - Math.PI / 2;

		s.ctx.strokeStyle = radar_stroke(s, b, stereo, band_cols);
		s.ctx.beginPath();
		s.ctx.arc(geom.cx, geom.cy, r, a0 - spread, a0 + spread);
		s.ctx.stroke();
	}
}

/* fade the old trail, then draw this frame's arcs on top of it */
function radar_draw(s: t_radar_state, dt_s: number): void
{
	/* 1. the trail: destination-out at ease(dt, 0.16) */
	const { size } = radar_geom_of(s);

	s.ctx.globalCompositeOperation = "destination-out";
	s.ctx.fillStyle = `rgba(0,0,0,${lib_ease(dt_s, 0.16)})`;
	s.ctx.fillRect(0, 0, size, size);
	s.ctx.globalCompositeOperation = "source-over";

	/* 2. the arcs: thicker on big squares, round ends, 85 % alpha */
	s.ctx.lineWidth = Math.max(1.5, size / 260) * s.surface.dpr();
	s.ctx.lineCap = "round";
	s.ctx.globalAlpha = 0.85;
	radar_arcs(s);
	s.ctx.globalAlpha = 1;
}

/* the dB rings, with their labels on big squares only */
function radar_draw_rings(s: t_radar_state, g: t_geom): void
{
	/* 1. one ring per dB, the label just above its top */
	const c = s.bg_ctx;
	const dpr = s.surface.dpr();
	const roles = s.theme.roles();

	for (const db of RING_DB)
	{
		const rr = radar_frac(db) * g.r;

		c.strokeStyle = roles.surface2;
		c.beginPath();
		c.arc(g.cx, g.cy, rr, 0, 2 * Math.PI);
		c.stroke();
		if (g.small)
			continue;
		c.fillStyle = roles.muted;
		c.fillText(`${db}`, g.cx + 3 * dpr, g.cy - rr - 2 * dpr);
	}
}

/* the spokes from the centre to the rim */
function radar_draw_spokes(s: t_radar_state, g: t_geom): void
{
	const c = s.bg_ctx;

	c.strokeStyle = s.theme.roles().surface1;
	for (let a = 0; a < SPOKES; a++)
	{
		const t = (a * Math.PI) / 4;

		c.beginPath();
		c.moveTo(g.cx, g.cy);
		c.lineTo(g.cx + Math.sin(t) * g.r, g.cy - Math.cos(t) * g.r);
		c.stroke();
	}
}

/* FRONT and BACK at the top and bottom, L and R at the sides */
function radar_draw_labels(s: t_radar_state, g: t_geom): void
{
	/* 1. the centred words above and below the rim */
	const c = s.bg_ctx;
	const dpr = s.surface.dpr();
	const off = (g.small ? 8 : 14) * dpr;

	c.fillStyle = s.theme.roles().subtle;
	c.textAlign = "center";
	c.textBaseline = "middle";
	c.fillText(
		g.small ? "FRONT" : "FRONT · mono / in phase", g.cx, g.cy - g.r - off);
	c.fillText(
		g.small ? "BACK" : "BACK · out of phase", g.cx, g.cy + g.r + off);
	/* 2. the sides, at the middle height */
	c.textAlign = "left";
	c.fillText("L", 3 * dpr, g.cy);
	c.textAlign = "right";
	c.fillText("R", g.size - 3 * dpr, g.cy);
}

/* the background: rings, spokes and labels, drawn once per size */
function radar_draw_bg(s: t_radar_state): void
{
	/* 1. the clear canvas and the line and font style */
	const g = radar_geom_of(s);

	s.bg_ctx.clearRect(0, 0, g.size, g.size);
	s.bg_ctx.lineWidth = s.surface.dpr();
	s.bg_ctx.font = s.surface.font(9);
	/* 2. the rings, the spokes, the labels */
	radar_draw_rings(s, g);
	radar_draw_spokes(s, g);
	radar_draw_labels(s, g);
}

/* size both canvases square to the main height, then redraw the background;
	a new size clears them, as the old layout did */
function radar_resize(s: t_radar_state): void
{
	/* 1. the side in device pixels, from the css height of the canvas */
	const side = Math.max(
		1, Math.round(s.canvas.clientHeight * s.surface.dpr()));

	/* 2. set both only when the side changed (setting clears them) */
	if (s.canvas.width !== side || s.canvas.height !== side)
	{
		s.canvas.width = side;
		s.canvas.height = side;
		s.bg_canvas.width = side;
		s.bg_canvas.height = side;
	}
	radar_draw_bg(s);
}

/* "centre" within 3 degrees, else the angle and the side it is on */
function radar_side(deg: number): string
{
	if (Math.abs(deg) < 3)
		return "centre";
	const side = deg < 0 ? "L" : "R";

	return `${Math.abs(deg).toFixed(0)}° ${side}`;
}

/* frequency, side, phase and level of band b, as the hover line shows them */
function radar_band_text(s: t_radar_state, b: number): string
{
	/* 1. the band's raw direction and level */
	const rad = s.feed.radar();
	const deg = (Math.atan2(rad.x[b], rad.y[b]) * 180) / Math.PI;

	/* 2. the line */
	const hz = format_hz(radar_band_hz(b));
	const phase = format_signed(rad.y[b], 2);
	const level = format_num(rad.lev[b]);

	return `${hz}Hz · ${radar_side(deg)} · phase ${phase} · ${level} dB`;
}

/* hover text for a point in device pixels: the nearest arc within 14 css px,
	else the explanation */
function radar_readout(s: t_radar_state, x: number, y: number): string
{
	/* 1. the nearest arc end to the point */
	const g = radar_geom_of(s);
	let best = -1;
	let best_d = READOUT_REACH_CSS * s.surface.dpr();

	for (let b = 0; b < RADAR_BANDS; b++)
	{
		const { r, th } = radar_arc(s, b);

		if (r < 1)
			continue;
		const px = g.cx + Math.sin(th) * r;
		const py = g.cy - Math.cos(th) * r;
		const d = Math.hypot(px - x, py - y);

		if (d < best_d)
		{
			best_d = d;
			best = b;
		}
	}

	/* 2. nothing near: the explanation; else the band */
	if (best < 0)
		return EXPLAIN;
	return radar_band_text(s, best);
}

export function radar_create(deps: t_radar_deps): t_radar_ui
{
	/* 1. the state: the background context is fetched once */
	const s: t_radar_state = {
		canvas: deps.canvas,
		bg_canvas: deps.bg_canvas,
		ctx: deps.ctx,
		bg_ctx: deps.bg_canvas.getContext("2d") as CanvasRenderingContext2D,
		surface: deps.surface,
		theme: deps.theme,
		feed: deps.feed,
		view: deps.view,
	};

	/* 2. the drawer: the tile contract, plus resize */
	return {
		id: "radar",
		speed: "fast",
		draw: (_now_ms, dt_s) => radar_draw(s, dt_s),
		readout: (x, y) => radar_readout(s, x, y),
		resize: () => radar_resize(s),
	};
}
