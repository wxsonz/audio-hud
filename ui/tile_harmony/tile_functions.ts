// The chord-function tile: the live chord as a roman numeral, the last chords
// as a strip coloured by function, and the matched progression name.
// Moved from hud.ts lines 1009-1020, 1136-1143, 1193-1245, readout func
// branch (1511-1521).
import type {
	t_cell, t_chord_step, t_stats, t_tile, t_tile_view,
} from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_ease } from "../../lib/index.ts";
import { face_cell } from "../faces/index.ts";
import {
	format_escape, format_key_short,
} from "../format/index.ts";
import {
	FUNC_NOTE, FUNC_ROLE, PROG_APPROX, PROG_NOTE,
} from "./harmony_notes.ts";

/* the strip animation state: the one per-frame state of this tile (002) */
type t_func_state =
{
	deps: t_tile_deps;
	/* displayed chord-strip widths, newest first */
	tl_w: number[];
	/* chord count and last chord length of the previous frame */
	tl_n: number;
	tl_last: number;
	/* frame time of the previous drawn frame; 0 before the first */
	func_at: number;
	/* the stats object of the last frame and the frame time it first showed */
	seen: t_stats | null;
	stats_at: number;
};

/* the picture cut into the big numeral, the strip and the name line */
type t_geom =
{
	W: number;
	H: number;
	top_h: number;
	tl_y: number;
	tl_h: number;
	prog_y: number;
};

/* a chord is shown when the detector is this sure of it */
const CHORD_SCORE = 0.6;
/* the key is shown when the detector is this sure of it */
const KEY_SCORE = 0.5;
/* shortest width of a chord in the strip, seconds */
const MIN_DUR_S = 0.3;
/* the live chord is extrapolated for at most this long between stats */
const LIVE_MAX_S = 0.25;

function func_geom(deps: t_tile_deps): t_geom
{
	const dpr = deps.surface.dpr();
	const W = deps.canvas.width;
	const H = deps.canvas.height;
	const top_h = Math.round(H * 0.4);
	const prog_h = 13 * dpr;

	return {
		W, H, top_h,
		tl_y: top_h + 3 * dpr,
		tl_h: Math.max(12 * dpr, H - top_h - prog_h - 6 * dpr),
		prog_y: H - prog_h,
	};
}

/* the colour of a chord function; the others are muted */
function func_colour(deps: t_tile_deps, kind: string): string
{
	const roles = deps.theme.roles();

	return roles[FUNC_ROLE[kind] ?? "muted"];
}

/* the progression as the tile writes it: "≈ " for a near match, the
	Japanese name first when there is one */
function func_prog_name(s: t_stats): string
{
	if (!s.prog)
		return "";
	const approx = s.prog.approx ? "≈ " : "";
	const jp = s.prog.jp ? `${s.prog.jp} ` : "";

	return `${approx}${jp}${s.prog.name}`;
}

/* the line under the strip */
function func_prog_line(s: t_stats): string
{
	if (!s.prog)
		return "no named progression yet";
	if (s.prog.unnamed)
		return `loop · ${s.prog.romans}`;
	return `${func_prog_name(s)} · ${s.prog.romans}`;
}

/* its colour: named accent, unnamed subtle, none muted */
function func_prog_colour(deps: t_tile_deps, s: t_stats): string
{
	const roles = deps.theme.roles();

	if (!s.prog)
		return roles.muted;
	if (s.prog.unnamed)
		return roles.subtle;
	return roles.accent;
}

/* the big roman numeral, the chord and the function beside it */
function func_draw_head(deps: t_tile_deps, s: t_stats, g: t_geom): void
{
	/* 1. the numeral, big, coloured by its function */
	const c = deps.ctx;
	const roles = deps.theme.roles();
	const dpr = deps.surface.dpr();
	const rn = s.roman || "–";

	c.font = deps.surface.font(
		Math.max(12, Math.min(28, (g.top_h / dpr) * 0.8)));
	c.fillStyle = roles.muted;
	if (s.roman)
		c.fillStyle = func_colour(deps, s.kind);
	c.fillText(rn, 2 * dpr, g.top_h / 2);

	/* 2. the chord and its function to the right of it */
	const x2 = 2 * dpr + c.measureText(rn).width + 8 * dpr;

	c.font = deps.surface.font(10);
	c.fillStyle = roles.fg;
	c.fillText(s.chordScore > CHORD_SCORE ? s.chord : "", x2, g.top_h * 0.32);
	c.fillStyle = roles.muted;
	c.fillText(s.func || "", x2, g.top_h * 0.72);
}

/* widths are shares of the chords' durations. The live chord grows between
	the 10 Hz stats (extrapolated) and every width glides, keyed by distance
	from the newest chord so the strip slides when a chord is added. */
function func_strip_widths(
	st: t_func_state, s: t_stats, now_ms: number): number
{
	/* 1. the target durations, the live chord extended while playing */
	const tl = s.timeline;
	let live = 0;

	if (st.deps.player.is_playing())
		live = Math.min(LIVE_MAX_S, (now_ms - st.stats_at) / 1000);
	const dur = tl.map((t, i) =>
		Math.max(MIN_DUR_S, t.dur + (i === tl.length - 1 ? live : 0)));
	const since = Math.min(LIVE_MAX_S, (now_ms - st.func_at) / 1000);
	const kk = lib_ease(since, 0.12);
	const last_dur = tl[tl.length - 1].dur;

	/* 2. a new chord began: it grows from nothing */
	if (tl.length > st.tl_n || last_dur < st.tl_last - 0.05)
		st.tl_w.unshift(MIN_DUR_S);
	st.tl_n = tl.length;
	st.tl_last = last_dur;
	st.tl_w.length = tl.length;

	/* 3. every width glides toward its target */
	for (let i = 0; i < tl.length; i++)
	{
		const k = tl.length - 1 - i;

		if (st.tl_w[k] === undefined)
			st.tl_w[k] = dur[i];
		else
			st.tl_w[k] += (dur[i] - st.tl_w[k]) * kk;
	}
	return st.tl_w.reduce((a, d) => a + d, 0);
}

/* one chord of the strip: a tinted block, a bar under it, its numeral */
function func_draw_step(
	st: t_func_state, t: t_chord_step, last: boolean,
	box: { x: number; w: number; g: t_geom }): void
{
	/* 1. the colour of the function */
	const deps = st.deps;
	const c = deps.ctx;
	const dpr = deps.surface.dpr();
	const col = func_colour(deps, t.kind);
	const { x, w, g } = box;

	/* 2. the tinted block and the bar under it */
	c.fillStyle = deps.theme.rgba(col, last ? 0.45 : 0.2);
	c.fillRect(x + dpr, g.tl_y, w - 2 * dpr, g.tl_h);
	c.fillStyle = col;
	c.fillRect(x + dpr, g.tl_y + g.tl_h - 2 * dpr, w - 2 * dpr, 2 * dpr);

	/* 3. the numeral, when the block is wide enough */
	if (w > 18 * dpr)
	{
		c.fillStyle = deps.theme.roles().fg;
		c.fillText(t.roman, x + w / 2, g.tl_y + g.tl_h / 2);
	}
}

function func_draw_strip(
	st: t_func_state, s: t_stats, g: t_geom, now_ms: number): void
{
	const tl = s.timeline;
	const tot = func_strip_widths(st, s, now_ms);
	let x = 0;

	st.deps.ctx.textAlign = "center";
	for (let i = 0; i < tl.length; i++)
	{
		const w = (st.tl_w[tl.length - 1 - i] / tot) * g.W;

		func_draw_step(st, tl[i], i === tl.length - 1, { x, w, g });
		x += w;
	}
}

function func_draw(st: t_func_state, now_ms: number): void
{
	/* 1. clear; without a confident key only the waiting text */
	const deps = st.deps;
	const c = deps.ctx;
	const dpr = deps.surface.dpr();
	const s = deps.feed.stats();
	const g = func_geom(deps);

	c.clearRect(0, 0, g.W, g.H);
	c.textBaseline = "middle";
	c.textAlign = "left";
	if (s === null || !s.key || s.keyScore <= KEY_SCORE)
	{
		c.font = deps.surface.font(10);
		c.fillStyle = deps.theme.roles().muted;
		c.fillText("listening for chords in a key…", 2 * dpr, g.H / 2);
		return;
	}

	/* 2. a new stats object starts the live clock */
	if (s !== st.seen)
	{
		st.seen = s;
		st.stats_at = now_ms;
	}

	/* 3. the numeral, the strip, the progression line */
	func_draw_head(deps, s, g);
	if (s.timeline.length)
		func_draw_strip(st, s, g, now_ms);
	c.textAlign = "left";
	c.font = deps.surface.font(10);
	c.fillStyle = func_prog_colour(deps, s);
	c.fillText(func_prog_line(s), 2 * dpr, g.prog_y + 6 * dpr);
	st.func_at = now_ms;
}

/* the header word: the progression, else the chord's job */
function func_view_em(s: t_stats): string
{
	if (s.prog)
	{
		if (s.prog.unnamed)
			return `loop ${s.prog.romans}`;
		return (s.prog.approx ? "≈ " : "") + (s.prog.jp || s.prog.name);
	}
	if (s.roman)
		return `${s.roman} · ${s.func}`;
	return "";
}

function func_view(s: t_stats): t_tile_view
{
	let nums = "<i>listening for chords in a key…</i>";

	if (s.roman)
	{
		const named = s.prog && !s.prog.unnamed;
		const prog = named && s.prog
			? ` <i>·</i> ${format_escape(s.prog.name)}` : "";

		nums = `${format_escape(s.chord)} <i>=</i> ${s.roman} `
			+ `<i>·</i> ${s.func}${prog}`;
	}
	return { em: func_view_em(s), nums, level: 0 };
}

function func_cells(s: t_stats): t_cell[]
{
	/* 1. the progression cell: unnamed loops in italics */
	let prog = "–";

	if (s.prog)
	{
		prog = format_escape(func_prog_name(s));
		if (s.prog.unnamed)
			prog = "<i>unnamed loop</i>";
	}

	/* 2. the face, most important first */
	const now = s.roman ? `<b>${s.roman}</b>` : "–";
	const chord = s.chordScore > CHORD_SCORE ? s.chord : "";
	const last = s.timeline.slice(-5).map((t) => t.roman).join(" ") || "–";

	return [
		face_cell("now", now, format_escape(chord), 0),
		face_cell("function", s.func || "–", "", 1),
		face_cell("progression", prog, "", 1),
		face_cell("as", s.prog ? s.prog.romans : "–", "", 2),
		face_cell("last", last, "", 2),
		face_cell("key", s.key ? format_key_short(s.key) : "–", "", 3),
	];
}

/* the hover text of the strip: the chord under x, from the stats durations */
function func_readout_step(s: t_stats, x: number, w: number): string | null
{
	/* 1. the total, then walk the chords left to right */
	const tl = s.timeline;
	const tot = tl.reduce((a, t) => a + Math.max(MIN_DUR_S, t.dur), 0);
	let x0 = 0;

	/* 2. the one whose block holds x */
	for (const t of tl)
	{
		const wt = (Math.max(MIN_DUR_S, t.dur) / tot) * w;

		if (x < x0 + wt)
		{
			return `${t.roman} = ${t.name} · ${t.func} · held `
				+ `${t.dur.toFixed(1)} s — ${FUNC_NOTE[t.kind] ?? ""}`;
		}
		x0 += wt;
	}
	return null;
}

function func_readout(deps: t_tile_deps, x: number, y: number): string
{
	/* 1. nothing without stats; the line under the strip explains the loop */
	const s = deps.feed.stats();

	if (s === null)
		return "";
	const g = func_geom(deps);

	if (y >= g.prog_y && s.prog?.unnamed)
	{
		return `${s.prog.romans}: a chord loop with no common name, `
			+ "repeated twice in a row";
	}
	if (y >= g.prog_y && s.prog)
	{
		const approx = s.prog.approx ? ` (${PROG_APPROX})` : "";
		const jp = s.prog.jp ? `${s.prog.jp} · ` : "";

		return `${jp}${s.prog.name} (${s.prog.pat} in major terms): `
			+ `${PROG_NOTE[s.prog.name] ?? ""}${approx}`;
	}

	/* 2. the strip: the chord under the pointer */
	if (y >= g.tl_y && y <= g.tl_y + g.tl_h && s.timeline.length)
	{
		const step = func_readout_step(s, x, g.W);

		if (step !== null)
			return step;
	}

	/* 3. the live chord */
	if (!s.roman)
		return "roman numerals need a confident key and chord";
	return `${s.chord} is ${s.roman} in ${s.key}: ${s.func} — `
		+ `${FUNC_NOTE[s.kind] ?? ""}`;
}

export function tile_functions_create(deps: t_tile_deps): t_tile
{
	const st: t_func_state = {
		deps, tl_w: [], tl_n: 0, tl_last: 0, func_at: 0,
		seen: null, stats_at: 0,
	};

	return {
		id: deps.id,
		speed: "fast",
		draw: (now_ms) => func_draw(st, now_ms),
		view: func_view,
		cells: func_cells,
		readout: (x, y) => func_readout(deps, x, y),
	};
}
