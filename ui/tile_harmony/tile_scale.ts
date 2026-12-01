// The scale tile: how much the track uses each of the 12 degrees above its
// tonic, the mode's scale outlined and its colour note lit.
// Moved from hud.ts lines 1017-1020, 1144-1150, 1246-1264 and the scale
// branch of readout (1522-1530).
import type {
	t_cell, t_stats, t_tile, t_tile_view,
} from "../../shared/index.ts";
import { NOTES } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp } from "../../lib/index.ts";
import { face_cell } from "../faces/index.ts";
import { DEG, MODE_NOTE } from "./harmony_notes.ts";

/* the picture: a column per degree, bars from `top` down to `bot` */
type t_geom = { W: number; H: number; cw: number; top: number; bot: number };

/* the key is shown when the detector is this sure of it */
const KEY_SCORE = 0.5;

function scale_geom(deps: t_tile_deps): t_geom
{
	const dpr = deps.surface.dpr();
	const W = deps.canvas.width;
	const H = deps.canvas.height;

	return { W, H, cw: W / 12, top: 4 * dpr, bot: H - 24 * dpr };
}

/* the share of the notes at degree d above the tonic */
function scale_prof(s: t_stats, d: number): number
{
	return s.prof[(s.keyRoot + d) % 12];
}

/* what one frame of the picture needs: stats, geometry, the tallest bar */
type t_frame = { s: t_stats; g: t_geom; mx: number };

/* one degree: the outline when in the mode, the bar, its two labels */
function scale_draw_degree(
	deps: t_tile_deps, f: t_frame, d: number): void
{
	/* 1. the mode's notes, and the colour notes among them */
	const { s, g, mx } = f;
	const c = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();
	const in_scale = (s.mode?.scale ?? []).includes(d);
	const lit = (s.mode?.charDeg ?? []).includes(d);
	const x = d * g.cw;
	const h = (scale_prof(s, d) / mx) * (g.bot - g.top);

	/* 2. the outline of a degree in the mode */
	if (in_scale)
	{
		c.strokeStyle = lit ? roles.accent : roles.surface2;
		c.lineWidth = dpr;
		c.strokeRect(x + g.cw * 0.1, g.top, g.cw * 0.8, g.bot - g.top);
	}

	/* 3. the bar: lit accent, in the mode fg, outside subtle */
	c.fillStyle = deps.theme.rgba(roles.subtle, 0.25);
	if (in_scale)
		c.fillStyle = deps.theme.rgba(roles.fg, 0.55);
	if (lit)
		c.fillStyle = roles.accent;
	c.fillRect(x + g.cw * 0.2, g.bot - h, g.cw * 0.6, h);

	/* 4. the degree name and the note under it */
	c.font = deps.surface.font(9);
	c.fillStyle = roles.muted;
	if (in_scale)
		c.fillStyle = roles.fg;
	if (lit)
		c.fillStyle = roles.accent;
	c.fillText(DEG[d], x + g.cw / 2, g.bot + 2 * dpr);
	c.fillStyle = roles.muted;
	c.fillText(NOTES[(s.keyRoot + d) % 12], x + g.cw / 2, g.bot + 12 * dpr);
}

function scale_draw(deps: t_tile_deps): void
{
	/* 1. clear; without a confident key only the waiting text */
	const c = deps.ctx;
	const dpr = deps.surface.dpr();
	const s = deps.feed.stats();
	const g = scale_geom(deps);

	c.clearRect(0, 0, g.W, g.H);
	if (s === null || !s.key || s.keyScore <= KEY_SCORE)
	{
		c.font = deps.surface.font(10);
		c.fillStyle = deps.theme.roles().muted;
		c.textAlign = "left";
		c.textBaseline = "middle";
		c.fillText("needs a key", 2 * dpr, g.H / 2);
		return;
	}

	/* 2. the tallest degree scales every bar */
	let mx = 1e-9;

	for (let d = 0; d < 12; d++)
		mx = Math.max(mx, scale_prof(s, d));

	/* 3. the 12 degrees */
	c.textAlign = "center";
	c.textBaseline = "top";
	for (let d = 0; d < 12; d++)
		scale_draw_degree(deps, { s, g, mx }, d);

	/* 4. the label chip, only when the picture carries the numbers */
	const md = s.mode;
	const chr = md?.char ? ` · ${md.char}` : "";

	if (deps.carries_values(deps.id) && md)
	{
		deps.ctx.font = deps.surface.font(10);
		deps.surface.tag(c, {
			txt: `${NOTES[s.keyRoot]} ${md.name}${chr}`,
			x: 3 * dpr,
			y: 10 * dpr,
			col: deps.theme.roles().fg,
			align: "left",
		});
	}
}

function scale_view(s: t_stats): t_tile_view
{
	const md = s.mode;

	if (!md)
		return { em: "", nums: "<i>needs a key</i>", level: 0 };
	const colour = md.char ? `<b>${md.char}</b>` : "<i>no colour note</i>";

	return {
		em: `${NOTES[s.keyRoot]} ${md.name}`,
		nums: `${colour} <i>· tonic</i> ${NOTES[s.keyRoot]}`,
		level: 0,
	};
}

function scale_cells(s: t_stats): t_cell[]
{
	const md = s.mode;
	const lit = (md?.charDeg ?? []).map((d) =>
		face_cell(DEG[d], `${(scale_prof(s, d) * 100).toFixed(0)}%`,
			"of notes", 2));

	return [
		face_cell("mode", md ? `<b>${md.name}</b>` : "–", "", 0),
		face_cell("colour", md?.char || "–", "", 1),
		face_cell("tonic", s.key ? NOTES[s.keyRoot] : "–", "", 2),
		...lit,
		face_cell("scale", md ? md.scale.map((d) => DEG[d]).join(" ") : "–",
			"", 3),
	];
}

function scale_readout(deps: t_tile_deps, x: number): string
{
	/* 1. nothing without stats; a mode needs a key */
	const s = deps.feed.stats();

	if (s === null)
		return "";
	const md = s.mode;

	if (!md)
		return "the scale degrees a track uses need a key first";

	/* 2. the degree under the pointer */
	const d = lib_clamp(Math.floor((x / deps.canvas.width) * 12), 0, 11);
	const used = scale_prof(s, d) * 100;
	const where = md.scale.includes(d) ? `in ${md.name}` : "outside the mode";
	const note = MODE_NOTE[md.name] ?? "";
	const tail = md.charDeg.includes(d)
		? ` — ${md.char}: ${note}` : ` · ${md.name}: ${note}`;

	return `${DEG[d]} (${NOTES[(s.keyRoot + d) % 12]}): `
		+ `${used.toFixed(0)}% of the notes · ${where}${tail}`;
}

export function tile_scale_create(deps: t_tile_deps): t_tile
{
	return {
		id: deps.id,
		speed: "slow",
		draw: () => scale_draw(deps),
		view: scale_view,
		cells: scale_cells,
		readout: (x) => scale_readout(deps, x),
	};
}
