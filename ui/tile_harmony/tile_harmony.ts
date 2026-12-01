// The harmony tile: the circle of fifths filled by chroma, the chord tones
// outlined, the key root dotted. Moved from hud.ts lines 805-831, 1009-1012,
// 1092-1100 and the harm branch of readout (1499-1510).
import type {
	t_cell, t_stats, t_tile, t_tile_view,
} from "../../shared/index.ts";
import { NOTES } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { face_cell } from "../faces/index.ts";
import {
	format_key_chord, format_key_short, format_num, format_signed,
} from "../format/index.ts";
import { FIFTHS } from "./harmony_notes.ts";

/* centre, outer and inner radius of the ring, and the smaller canvas side */
type t_geom = { cx: number; cy: number; R: number; r0: number; size: number };

/* a chord is shown when the detector is this sure of it */
const CHORD_SCORE = 0.6;
/* the key is shown when the detector is this sure of it */
const KEY_SCORE = 0.5;
/* below this level (dB) the chord in the middle is not trusted */
const CHORD_LEVEL = -60;

function harm_geom(deps: t_tile_deps): t_geom
{
	const w = deps.canvas.width;
	const h = deps.canvas.height;
	const size = Math.min(w, h);
	const R = size / 2 - 2 * deps.surface.dpr();

	return { cx: w / 2, cy: h / 2, R, r0: R * 0.56, size };
}

/* the chord to name: "–" when it is not sure or the sound is too quiet */
function harm_chord_name(s: t_stats): string
{
	if (s.chordScore > CHORD_SCORE && s.level > CHORD_LEVEL)
		return s.chord;
	return "–";
}

/* one wedge of the ring: a ring slice from angle a0 to a1 */
function harm_wedge(
	deps: t_tile_deps, g: t_geom, a0: number, a1: number): void
{
	const c = deps.ctx;

	c.beginPath();
	c.arc(g.cx, g.cy, g.R, a0, a1);
	c.arc(g.cx, g.cy, g.r0, a1, a0, true);
	c.closePath();
}

/* the wedge of pitch class pc at position i of the circle, its outline,
	its note name and the key dot */
function harm_draw_wedge(
	deps: t_tile_deps, g: t_geom, s: t_stats | null, i: number): void
{
	/* 1. the angles, the colours and whether anything is heard */
	const c = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();
	const pc = FIFTHS[i];
	const heard = s !== null && s.heard;
	const a = -Math.PI / 2 + (i * Math.PI) / 6;
	const rm = (g.R + g.r0) / 2;

	/* 2. the fill by chroma, then the background-coloured seam */
	harm_wedge(deps, g, a - Math.PI / 12, a + Math.PI / 12);
	c.fillStyle = roles.surface0;
	c.fill();
	if (s !== null && heard)
	{
		c.fillStyle = deps.theme.rgba(roles.accent, s.chroma[pc] * 0.85);
		c.fill();
	}
	c.lineWidth = 1.5 * dpr;
	c.strokeStyle = roles.bg;
	c.stroke();

	/* 3. chord tones outlined */
	if (s !== null && heard && s.chordScore > CHORD_SCORE
		&& s.chordTones.includes(pc))
	{
		c.strokeStyle = roles.fg;
		c.stroke();
	}

	/* 4. the note name, dark on a bright wedge */
	c.font = deps.surface.font(g.size < 90 * dpr ? 7 : 9);
	c.textAlign = "center";
	c.textBaseline = "middle";
	c.fillStyle = roles.muted;
	if (s !== null && heard && s.chroma[pc] > CHORD_SCORE)
		c.fillStyle = roles.bg;
	c.fillText(NOTES[pc], g.cx + Math.cos(a) * rm, g.cy + Math.sin(a) * rm);

	/* 5. the key root marker (fg: red is reserved for problems) */
	if (s !== null && heard && s.keyScore > KEY_SCORE && pc === s.keyRoot)
	{
		c.fillStyle = roles.fg;
		c.beginPath();
		c.arc(
			g.cx + Math.cos(a) * (g.R + 0.5 * dpr),
			g.cy + Math.sin(a) * (g.R + 0.5 * dpr),
			2.5 * dpr, 0, 2 * Math.PI);
		c.fill();
	}
}

function harm_draw(deps: t_tile_deps): void
{
	/* 1. clear, then the 12 wedges in circle-of-fifths order */
	const c = deps.ctx;
	const g = harm_geom(deps);
	const s = deps.feed.stats();

	c.clearRect(0, 0, deps.canvas.width, deps.canvas.height);
	for (let i = 0; i < FIFTHS.length; i++)
		harm_draw_wedge(deps, g, s, i);

	/* 2. the chord name in the middle */
	c.font = deps.surface.font(g.size < 90 * deps.surface.dpr() ? 10 : 13);
	c.fillStyle = deps.theme.roles().fg;
	c.textAlign = "center";
	c.textBaseline = "middle";
	c.fillText(
		s !== null && s.heard ? harm_chord_name(s) : "–", g.cx, g.cy);
}

function harm_view(s: t_stats): t_tile_view
{
	const em = s.keyScore > KEY_SCORE ? `${s.key} · ${s.camelot}` : "";
	const nums = `<i>chord</i> ${harm_chord_name(s)} `
		+ `<i>· r</i> ${format_num(s.keyScore, 2)} `
		+ `<i>· tune</i> ${format_signed(s.tune, 0)}¢`;

	return { em, nums, level: 0 };
}

/* one of the two alternative keys */
function harm_alt(s: t_stats, i: number): t_cell
{
	const k = s.keyTop[i];

	if (!k)
		return face_cell("alt", "–", "", 3);
	return face_cell(
		"alt", format_key_chord(k[0]), k[1].toFixed(2).replace(/^0/, ""), 3);
}

function harm_cells(s: t_stats): t_cell[]
{
	/* 1. the key, its tuning and the chord */
	const key = s.key ? `<b>${format_key_short(s.key)}</b>` : "–";
	const chord = s.chordScore > CHORD_SCORE ? s.chord : "–";
	const prev = s.chords.slice(-3, -1).reverse().join(" ") || "–";

	/* 2. the face, most important first */
	return [
		face_cell("key", key, "", 1),
		face_cell("camelot", s.camelot || "–", "", 1),
		face_cell("tune", format_signed(s.tune, 0), "¢", 1),
		face_cell("chord", chord, "", 0),
		face_cell("r", format_num(s.keyScore, 2), "", 2),
		face_cell("rel", s.relKey ? format_key_chord(s.relKey) : "–", "", 2),
		face_cell("prev", prev, "", 2),
		face_cell("bass", s.bass || "–", "", 2),
		harm_alt(s, 1),
		harm_alt(s, 2),
		face_cell("A4", format_num(s.a4), "Hz", 3),
	];
}

/* the hover text: the middle gives the chord and keys, a wedge its note */
function harm_readout(deps: t_tile_deps, x: number, y: number): string
{
	/* 1. nothing without stats; the distance from the centre decides */
	const s = deps.feed.stats();

	if (s === null)
		return "";
	const g = harm_geom(deps);
	const d = Math.hypot(x - g.cx, y - g.cy);

	/* 2. the middle: the chord and the other keys */
	if (d < g.r0)
	{
		const alts = s.keyTop.slice(1)
			.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(" · ");

		return `chord ${s.chordScore > CHORD_SCORE ? s.chord : "–"} `
			+ `(${format_num(s.chordScore, 2)}) · key ${s.key || "–"} `
			+ `r ${format_num(s.keyScore, 2)} · ${alts}`;
	}
	if (d > g.R + 4 * deps.surface.dpr())
		return "";

	/* 3. a wedge: its pitch class from the angle */
	let a = Math.atan2(y - g.cy, x - g.cx) + Math.PI / 2;

	if (a < 0)
		a += 2 * Math.PI;
	const pc = FIFTHS[Math.round(a / (Math.PI / 6)) % 12];
	const in_chord = s.chordTones.includes(pc) && s.chordScore > CHORD_SCORE;

	return `${NOTES[pc]} · chroma ${format_num(s.chroma[pc], 2)}`
		+ `${in_chord ? ` · in ${s.chord}` : ""} · circle of fifths`;
}

export function tile_circle_create(deps: t_tile_deps): t_tile
{
	return {
		id: deps.id,
		speed: "slow",
		draw: () => harm_draw(deps),
		view: harm_view,
		cells: harm_cells,
		readout: (x, y) => harm_readout(deps, x, y),
	};
}
