// The rhythm necklace tile: one bar per layer on a circle, step 0 at the top.
// Moved from hud.ts lines 1021-1022, 1151-1159, 1266-1313, 1526-1536.
import type { t_cell, t_neck, t_stats, t_tile, t_tile_view }
	from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_is_finite } from "../../lib/index.ts";
import { format_escape } from "../format/index.ts";
import { face_cell } from "../faces/index.ts";

/* the rings, low then mid then high, as a share of the radius */
const NECK_R = [0.42, 0.68, 0.94];
const LAYERS = ["low", "mid", "high"];
/* the sixteenth names inside a beat: 1, 1e, 1&, 1a */
const BEAT_PARTS = ["", "e", "&", "a"];

type t_neck_geom = { cx: number; cy: number; r: number };

function neck_geom(d: t_tile_deps): t_neck_geom
{
	const w = d.canvas.width;
	const h = d.canvas.height;

	const r = Math.min(w, h) / 2 - 8 * d.surface.dpr();

	return { cx: w / 2, cy: h / 2, r };
}

/* the angle of a step, step 0 at the top, clockwise */
function neck_angle(k: number, steps: number): number
{
	return -Math.PI / 2 + (k / steps) * 2 * Math.PI;
}

/* what to call a layer: its name, else its euclid rhythm, else its hits */
function neck_layer_name(nk: t_neck, i: number): string
{
	return format_escape(
		nk.names[i] || nk.euclid[i] || `${nk.active[i].length} hits`);
}

/* the rings and a spoke on each beat */
function neck_draw_frame(
	d: t_tile_deps, geom: t_neck_geom, steps: number): void
{
	const ctx = d.ctx;
	const roles = d.theme.roles();
	const { cx, cy, r } = geom;

	/* 1. the three rings */
	ctx.lineWidth = d.surface.dpr();
	for (const ring of NECK_R)
	{
		ctx.strokeStyle = roles.surface1;
		ctx.beginPath();
		ctx.arc(cx, cy, ring * r, 0, 2 * Math.PI);
		ctx.stroke();
	}
	/* 2. a spoke on each beat (every fourth step) */
	for (let k = 0; k < steps; k += 4)
	{
		const a = neck_angle(k, steps);

		ctx.strokeStyle = roles.surface2;
		ctx.beginPath();
		ctx.moveTo(cx + Math.cos(a) * 0.3 * r, cy + Math.sin(a) * 0.3 * r);
		ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
		ctx.stroke();
	}
}

/* the shape of one layer's active steps, then a dot per step */
function neck_draw_layer(
	d: t_tile_deps, geom: t_neck_geom, nk: t_neck,
	layer: { b: number; col: string }): void
{
	const { b, col } = layer;
	const ctx = d.ctx;
	const dpr = d.surface.dpr();
	const rr = NECK_R[b] * geom.r;
	const active = nk.active[b];
	const at = (k: number): [number, number] =>
	{
		const a = neck_angle(k, nk.steps);

		return [geom.cx + Math.cos(a) * rr, geom.cy + Math.sin(a) * rr];
	};

	/* 1. the shape of the active steps */
	if (active.length >= 2)
	{
		ctx.beginPath();
		active.forEach((k, i) =>
		{
			const [x, y] = at(k);

			if (i)
				ctx.lineTo(x, y);
			else
				ctx.moveTo(x, y);
		});
		ctx.closePath();
		ctx.fillStyle = d.theme.rgba(col, 0.12);
		ctx.fill();
		ctx.strokeStyle = d.theme.rgba(col, 0.85);
		ctx.lineWidth = 1.5 * dpr;
		ctx.stroke();
	}
	/* 2. a dot per step, bigger and brighter where the band is strong */
	for (let k = 0; k < nk.steps; k++)
	{
		const v = nk.bands[b][k];
		const [x, y] = at(k);

		if (active.includes(k))
			ctx.fillStyle = col;
		else
			ctx.fillStyle = d.theme.rgba(col, 0.2 + 0.45 * v);
		ctx.beginPath();
		ctx.arc(x, y, (1 + 2.2 * v) * dpr, 0, 2 * Math.PI);
		ctx.fill();
	}
}

/* a line from the centre to where we are in the bar */
function neck_draw_playhead(
	d: t_tile_deps, geom: t_neck_geom, now: number): void
{
	const bar_wall = d.feed.bar_wall_ms();
	const bar_ms = d.feed.bar_ms();
	const ctx = d.ctx;

	/* 1. no bar clock, no playhead */
	if (!lib_is_finite(bar_wall) || !lib_is_finite(bar_ms) || !(bar_ms > 0))
		return;
	/* 2. the line from the centre to the phase of the bar */
	const phase = ((((now - bar_wall) % bar_ms) + bar_ms) % bar_ms) / bar_ms;
	const a = -Math.PI / 2 + phase * 2 * Math.PI;

	ctx.strokeStyle = d.theme.rgba(d.theme.roles().accent, 0.85);
	ctx.lineWidth = d.surface.dpr();
	ctx.beginPath();
	ctx.moveTo(geom.cx, geom.cy);
	ctx.lineTo(geom.cx + Math.cos(a) * geom.r, geom.cy + Math.sin(a) * geom.r);
	ctx.stroke();
}

/* where to break a long groove name in two: near the middle space */
function neck_cut(name: string): number
{
	const mid = name.lastIndexOf(" ", Math.ceil(name.length / 2));

	if (mid > 0)
		return mid;
	return name.indexOf(" ");
}

/* the groove name in the middle, on two lines when it is too wide */
function neck_draw_groove(
	d: t_tile_deps, geom: t_neck_geom, groove: string): void
{
	const dpr = d.surface.dpr();
	const fg = d.theme.roles().fg;
	const { cx, cy, r } = geom;
	const tag = (txt: string, y: number): void =>
	{
		d.surface.tag(d.ctx, { txt, x: cx, y, col: fg, align: "center" });
	};

	/* 1. the size follows the ring; 2. one line, or two when too wide */
	d.ctx.font = d.surface.font(Math.max(8, Math.min(10, r / dpr / 4)));
	if (d.ctx.measureText(groove).width > 0.75 * r && groove.includes(" "))
	{
		const cut = neck_cut(groove);

		tag(groove.slice(0, cut), cy - 6 * dpr);
		tag(groove.slice(cut + 1), cy + 6 * dpr);
	}
	else
	{
		tag(groove, cy);
	}
}

function neck_draw(d: t_tile_deps, now: number): void
{
	/* 1. clear; a tile too small to read draws nothing */
	const geom = neck_geom(d);
	const stats = d.feed.stats();
	const nk = stats?.neck;
	const roles = d.theme.roles();

	d.ctx.clearRect(0, 0, d.canvas.width, d.canvas.height);
	if (geom.r < 8)
		return;
	/* 2. the empty frame; without a lock it says why it is empty */
	neck_draw_frame(d, geom, nk?.steps ?? 16);
	d.ctx.textAlign = "center";
	d.ctx.textBaseline = "middle";
	if (!nk)
	{
		d.ctx.font = d.surface.font(9);
		d.ctx.fillStyle = roles.muted;
		d.ctx.fillText("needs a tempo lock", geom.cx, geom.cy);
		return;
	}
	/* 3. the layers in the theme's frequency code, the playhead, the name */
	const colors = [roles.red, roles.yellow, roles.cyan];

	nk.bands.forEach((_band, b) =>
	{
		neck_draw_layer(d, geom, nk, { b, col: colors[b] });
	});
	neck_draw_playhead(d, geom, now);
	if (nk.groove)
		neck_draw_groove(d, geom, nk.groove);
}

function neck_view(s: t_stats): t_tile_view
{
	const nk = s.neck;

	if (!nk)
		return { em: "", nums: "<i>needs a tempo lock</i>", level: 0 };
	const layers = LAYERS.map((name, i) =>
		`<i>${name}</i> ${neck_layer_name(nk, i)}`);

	return { em: nk.groove ?? "", nums: layers.join(" "), level: 0 };
}

function neck_cells(s: t_stats): t_cell[]
{
	/* 1. the cells that depend on the necklace */
	const nk = s.neck;
	const groove = nk?.groove ? `<b>${format_escape(nk.groove)}</b>` : "–";
	const layers = LAYERS.map((name, i) =>
		face_cell(name, nk ? neck_layer_name(nk, i) : "–", "", 1));
	const swing = lib_is_finite(s.swing) ? `${s.swing.toFixed(0)}%` : "–";

	/* 2. groove, the layers, swing, the bar */
	return [
		face_cell("groove", groove, "", 0),
		...layers,
		face_cell("swing", swing, "", 2),
		face_cell(
			"bar", nk ? `${nk.steps} steps` : "–",
			lib_is_finite(s.bpm) ? `@${s.bpm}` : "", 3),
	];
}

/* the step under the pointer, counted clockwise from the top */
function neck_step_at(d: t_tile_deps, nk: t_neck, x: number, y: number): number
{
	const { cx, cy } = neck_geom(d);
	let a = Math.atan2(y - cy, x - cx) + Math.PI / 2;

	if (a < 0)
		a += 2 * Math.PI;
	return Math.round((a / (2 * Math.PI)) * nk.steps) % nk.steps;
}

function neck_readout(d: t_tile_deps, x: number, y: number): string
{
	/* 1. needs a necklace to point at */
	const nk = d.feed.stats()?.neck;

	if (!nk)
		return "rhythm necklace: needs a tempo lock";
	/* 2. the step, its place in the beat (1e&a) and each layer's strength */
	const k = neck_step_at(d, nk, x, y);
	const per = nk.steps / (nk.steps === 12 ? 3 : 4);
	const part = BEAT_PARTS[Math.round(((k % per) / per) * 4)] ?? "";
	const where = `${Math.floor(k / per) + 1}${part}`;
	const v = nk.bands.map((b) => `${(b[k] * 100).toFixed(0)}`).join("/");
	const names = LAYERS.map((name, i) =>
		`${name}: ${nk.names[i] || nk.euclid[i] || "–"}`);

	return `step ${k + 1}/${nk.steps} (${where}) · low/mid/high ${v}% · `
		+ names.join(" · ");
}

export function tile_neck_make(d: t_tile_deps): t_tile
{
	return {
		id: d.id,
		speed: "fast",
		draw: (now_ms) => neck_draw(d, now_ms),
		view: (s) => neck_view(s),
		cells: (s) => neck_cells(s),
		readout: (x, y) => neck_readout(d, x, y),
	};
}
