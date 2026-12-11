// The rhythm necklace tile: one bar per layer on a circle, step 0 at the top.
import type { t_cell, t_neck, t_stats, t_tile, t_tile_view }
	from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_is_finite } from "../../lib/index.ts";
import { format_escape, format_parts } from "../format/index.ts";
import { face_cell } from "../faces/index.ts";

/* the rings, low then mid then high, as a share of the radius */
const NECK_R = [0.42, 0.68, 0.94];
const LAYERS = ["low", "mid", "high"];
/* the sixteenth names inside a beat: 1, 1e, 1&, 1a */
const BEAT_PARTS = ["", "e", "&", "a"];
/* when the hand passes a dot: it swells and glows for about SWELL_MS, and a
 * ring runs out from it for RIPPLE_MS, RIPPLE_PX wide at the end */
const SWELL_MS = 90;
const RIPPLE_MS = 340;
const RIPPLE_PX = 9;

/* What the tile's header keeps for its title and the gap after it, and
 * what a letter of its words takes, css pixels (ui/page/style.css: "rhythm
 * necklace" in 10 px capitals, spaced). The groove's name is the header's;
 * the picture has it only on a tile too narrow for the header to show it. */
const HEAD_TITLE_PX = 110;
const HEAD_CHAR_PX = 6;

type t_neck_geom = { cx: number; cy: number; r: number };

/* how long ago the hand passed each step: the bar phase and the bar length */
type t_neck_hand = { phase: number; bar_ms: number };

function neck_geom(d: t_tile_deps): t_neck_geom
{
	const w = d.canvas.width;
	const h = d.canvas.height;

	const r = Math.max(0, Math.min(w, h) / 2 - 8 * d.surface.dpr());

	return { cx: w / 2, cy: h / 2, r };
}

/* the angle of a step, step 0 at the top, clockwise */
function neck_angle(k: number, steps: number): number
{
	return -Math.PI / 2 + (k / steps) * 2 * Math.PI;
}

/* what to call a layer: its name (kit, shape or Euclid), else its hits */
function neck_layer_name(nk: t_neck, i: number): string
{
	return format_escape(nk.names[i] || `${nk.active[i].length} hits`);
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

/* where the hand is in the bar (0 to 1) and how long a bar is; null
 * without a bar clock */
function neck_hand(d: t_tile_deps, now: number): t_neck_hand | null
{
	const bar_wall = d.feed.bar_wall_ms();
	const bar_ms = d.feed.bar_ms();

	if (!lib_is_finite(bar_wall) || !lib_is_finite(bar_ms) || !(bar_ms > 0))
		return null;
	return {
		phase: ((((now - bar_wall) % bar_ms) + bar_ms) % bar_ms) / bar_ms,
		bar_ms,
	};
}

/* ms since the hand last passed step k; Infinity without a bar clock */
function neck_hand_ago(
	hand: t_neck_hand | null, k: number, steps: number): number
{
	if (hand === null)
		return Infinity;
	const behind = (((hand.phase - k / steps) % 1) + 1) % 1;

	return behind * hand.bar_ms;
}

/* the tick on a lit dot the hand just passed: a glow, then a ring running
 * out from it and fading */
function neck_draw_tick(
	d: t_tile_deps,
	tick: { x: number; y: number; dot: number; col: string; ago: number }): void
{
	/* 1. long after the hand, nothing */
	const { x, y, dot, col, ago } = tick;
	const ctx = d.ctx;
	const dpr = d.surface.dpr();

	if (!(ago < RIPPLE_MS))
		return;
	/* 2. the glow: a soft disc under the dot, gone in a few SWELL_MS */
	const glow = Math.exp(-ago / SWELL_MS);

	ctx.fillStyle = d.theme.rgba(col, 0.3 * glow);
	ctx.beginPath();
	ctx.arc(x, y, dot * (1.6 + 1.6 * glow), 0, 2 * Math.PI);
	ctx.fill();
	/* 3. the ring: fast out, slowing down (ease out), fading as it goes */
	const t = ago / RIPPLE_MS;
	const out = 1 - (1 - t) * (1 - t);

	ctx.strokeStyle = d.theme.rgba(col, 0.75 * (1 - t) * (1 - t));
	ctx.lineWidth = Math.max(0.5, 1.5 - t) * dpr;
	ctx.beginPath();
	ctx.arc(x, y, dot + out * RIPPLE_PX * dpr, 0, 2 * Math.PI);
	ctx.stroke();
}

/* the shape of one layer's active steps, then a dot per step */
function neck_draw_layer(
	d: t_tile_deps, geom: t_neck_geom, nk: t_neck,
	layer: { b: number; col: string; hand: t_neck_hand | null }): void
{
	const { b, col, hand } = layer;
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
	/* 2. a dot per step, bigger and brighter where the band is strong; the
	 * hand that just passed it makes it swell, a lit one also rings */
	for (let k = 0; k < nk.steps; k++)
	{
		const v = nk.bands[b][k];
		const [x, y] = at(k);
		const lit = active.includes(k);
		const ago = neck_hand_ago(hand, k, nk.steps);
		const swell = Math.exp(-ago / SWELL_MS);
		const dot = (1 + 2.2 * v) * dpr;
		const grow = (lit ? 0.9 : 0.4 * v) * swell;

		if (lit)
		{
			neck_draw_tick(d, { x, y, dot, col, ago });
			ctx.fillStyle = col;
		}
		else
		{
			ctx.fillStyle = d.theme.rgba(col, 0.2 + (0.45 + 0.35 * swell) * v);
		}
		ctx.beginPath();
		ctx.arc(x, y, dot * (1 + grow), 0, 2 * Math.PI);
		ctx.fill();
	}
}

/* a line from the centre to where we are in the bar */
function neck_draw_playhead(
	d: t_tile_deps, geom: t_neck_geom, hand: t_neck_hand | null): void
{
	const ctx = d.ctx;

	/* 1. no bar clock, no playhead */
	if (hand === null)
		return;
	/* 2. the line from the centre to the phase of the bar */
	const a = -Math.PI / 2 + hand.phase * 2 * Math.PI;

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

/* whether the header has room for the first part of the groove's name */
function neck_header_fits(d: t_tile_deps, groove: string): boolean
{
	const first = format_parts(groove)[0] ?? "";
	const room = d.canvas.width / d.surface.dpr() - HEAD_TITLE_PX;

	return HEAD_CHAR_PX * first.length <= room;
}

/* The groove name on the picture, on two lines when it is too wide: under
 * the ring, where the tile is high enough for it; never across the ring. */
function neck_draw_groove(
	d: t_tile_deps, geom: t_neck_geom, groove: string): void
{
	const dpr = d.surface.dpr();
	const fg = d.theme.roles().fg;
	const { cx, cy, r } = geom;
	const mid = cy + r + 18 * dpr;
	const tag = (txt: string, y: number): void =>
	{
		d.surface.tag(d.ctx, { txt, x: cx, y, col: fg, align: "center" });
	};

	/* 1. the size follows the ring; 2. one line, or two when too wide */
	if (d.canvas.height - (cy + r) < 30 * dpr)
		return;
	d.ctx.font = d.surface.font(Math.max(8, Math.min(10, r / dpr / 4)));
	if (d.ctx.measureText(groove).width > 0.75 * r && groove.includes(" "))
	{
		const cut = neck_cut(groove);

		tag(groove.slice(0, cut), mid - 6 * dpr);
		tag(groove.slice(cut + 1), mid + 6 * dpr);
	}
	else
	{
		tag(groove, mid);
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
	const hand = neck_hand(d, now);

	nk.bands.forEach((_band, b) =>
	{
		neck_draw_layer(d, geom, nk, { b, col: colors[b], hand });
	});
	neck_draw_playhead(d, geom, hand);
	/* with the cells shown the header is wider than the picture and the
		cells name the layers: the name is not written a third time */
	if (nk.groove && !d.carries_values(d.id)
		&& !neck_header_fits(d, nk.groove))
		neck_draw_groove(d, geom, nk.groove);
}

function neck_view(s: t_stats): t_tile_view
{
	const nk = s.neck;

	if (!nk)
		return { em: [], nums: ["<i>needs a tempo lock</i>"], level: 0 };
	const layers = LAYERS.map((name, i) =>
		`<i>${name}</i> ${neck_layer_name(nk, i)}`);

	return { em: format_parts(nk.groove ?? ""), nums: layers, level: 0 };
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
		`${name}: ${nk.names[i] || "–"}`);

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
