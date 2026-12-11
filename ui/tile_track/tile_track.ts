// ui/tile_track: the track hexagon, six axes as percentiles of your own play
// log.
import type
{
	t_cell, t_stats, t_tile, t_tile_view, t_track_summary,
} from "../../shared/index.ts";
import type { t_library_view, t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import { format_escape, format_num } from "../format/index.ts";
import { face_cell } from "../faces/index.ts";

/* one corner of the hexagon. lo..hi is the fixed range used until the log
	has five tracks; cell_unit is the unit the numeric face prints */
type t_axis =
{
	name: string;
	field: string;
	v: number;
	lo: number;
	hi: number;
	unit: string;
	cell_unit: string;
};

/* the hexagon's centre and radius, in device pixels */
type t_geom = { cx: number; cy: number; radius: number };

/* six axes, LOUD at the top and clockwise; no stats yet gives NaN for the
	two that come from the stats, and the library means still apply */
function track_axes(s: t_stats | null, lib: t_library_view): t_axis[]
{
	/* 1. the table, one row per corner */
	return [
		{
			name: "LOUD", field: "I", v: s?.I ?? NaN, lo: -30, hi: -5,
			unit: "LUFS", cell_unit: "LUFS",
		},
		{
			name: "PUNCH", field: "PLR", v: s?.PLR ?? NaN, lo: 4, hi: 20,
			unit: "PLR dB", cell_unit: "dB",
		},
		{
			name: "DENSE", field: "onsetRate", v: lib.mean("onsetRate"),
			lo: 0, hi: 10, unit: "onsets/s", cell_unit: "/s",
		},
		{
			name: "WIDE", field: "side", v: lib.mean("side"), lo: 0, hi: 0.5,
			unit: "side", cell_unit: "",
		},
		{
			name: "BRIGHT", field: "centroid", v: lib.mean("centroid"),
			lo: 500, hi: 5000, unit: "Hz", cell_unit: "Hz",
		},
		{
			name: "LOW", field: "low", v: lib.mean("low"), lo: -6, hi: 6,
			unit: "dB vs pink", cell_unit: "dB",
		},
	];
}

/* the rank 0..1 of the value among your logged tracks; NaN when the value is
	missing or the log has fewer than five tracks (the view decides that) */
function track_pct(a: t_axis, lib: t_library_view): number
{
	if (!lib_is_finite(a.v))
		return NaN;
	return lib.percentile(a.field, a.v);
}

/* how far out the axis reaches, 0..1: its percentile, else its fixed range */
function track_reach(a: t_axis, lib: t_library_view): number
{
	/* 1. the percentile, when the log can give one */
	const p = track_pct(a, lib);

	if (lib_is_finite(p))
		return p;
	/* 2. the fixed range; the centroid is read on a log scale */
	if (a.field === "centroid")
		return lib_clamp(Math.log(a.v / a.lo) / Math.log(a.hi / a.lo), 0, 1);
	return lib_clamp((a.v - a.lo) / (a.hi - a.lo), 0, 1);
}

/* the raw value as the cells and the readout print it */
function track_value(a: t_axis): string
{
	if (a.field === "centroid")
		return format_num(a.v, 0);
	if (a.field === "side")
		return `${format_num(a.v * 100, 0)}%`;
	return format_num(a.v);
}

/* the names stand at this share of the radius, and a name with its
 * percentile over it is this high from its middle, css px */
const LABEL_AT = 1.16;
const LABEL_HALF = 11;

/* the hexagon: a box too narrow gets 3-letter names and a smaller radius;
 * the names at the top and the bottom stay inside the canvas */
function track_geom(canvas: HTMLCanvasElement, dpr: number): t_geom
{
	const W = canvas.width, H = canvas.height;

	return {
		cx: W / 2,
		cy: H / 2,
		radius: Math.min(
			W / 2 - (W < 170 * dpr ? 20 : 40) * dpr,
			(H / 2 - LABEL_HALF * dpr) / LABEL_AT),
	};
}

/* corner i at fraction t of the radius; corner 0 is straight up */
function track_vertex(g: t_geom, i: number, t: number): [number, number]
{
	const a = -Math.PI / 2 + (i * Math.PI) / 3;

	return [
		g.cx + Math.cos(a) * g.radius * t,
		g.cy + Math.sin(a) * g.radius * t,
	];
}

/* the angle of a point from the top, clockwise, in 0..2 pi */
function track_turn(dx: number, dy: number): number
{
	const a = Math.atan2(dy, dx) + Math.PI / 2;

	if (a < 0)
		return a + 2 * Math.PI;
	return a;
}

/* the label stands outward from the centre: right of it, left, or centred */
function track_align(x: number, cx: number): CanvasTextAlign
{
	if (x < cx - 2)
		return "right";
	if (x > cx + 2)
		return "left";
	return "center";
}

/* one closed ring of the grid at fraction t of the radius */
function track_ring(ctx: CanvasRenderingContext2D, g: t_geom, t: number): void
{
	ctx.beginPath();
	for (let i = 0; i <= 6; i++)
	{
		const [x, y] = track_vertex(g, i % 6, t);

		if (i)
			ctx.lineTo(x, y);
		else
			ctx.moveTo(x, y);
	}
	ctx.stroke();
}

/* the value as a filled hexagon, no corner closer than 4% of the radius */
function track_shape(
	deps: t_tile_deps, g: t_geom, axes: t_axis[]): void
{
	/* 1. the corners, then the fill and the outline in the accent */
	const { ctx, theme } = deps;
	const accent = theme.roles().accent;

	ctx.beginPath();
	axes.forEach((a, i) =>
	{
		const reach = Math.max(0.04, track_reach(a, deps.library));
		const [x, y] = track_vertex(g, i, reach);

		if (i)
			ctx.lineTo(x, y);
		else
			ctx.moveTo(x, y);
	});
	ctx.closePath();
	ctx.fillStyle = theme.rgba(accent, 0.35);
	ctx.fill();
	ctx.strokeStyle = accent;
	ctx.stroke();
}

/* each corner's name, and under it the percentile in the accent */
function track_labels(
	deps: t_tile_deps, g: t_geom, axes: t_axis[], W: number): void
{
	/* 1. the font, then the names in the muted role */
	const { ctx, theme, surface } = deps;
	const dpr = surface.dpr();

	ctx.font = surface.font(9);
	ctx.textBaseline = "middle";
	axes.forEach((a, i) =>
	{
		const [x, y] = track_vertex(g, i, LABEL_AT);
		const p = track_pct(a, deps.library);
		const named = W < 170 * dpr ? a.name.slice(0, 3) : a.name;

		ctx.textAlign = track_align(x, g.cx);
		ctx.fillStyle = theme.roles().muted;
		ctx.fillText(named, x, y - (lib_is_finite(p) ? 5 * dpr : 0));
		/* 2. the percentile, when there is one */
		if (lib_is_finite(p))
		{
			ctx.fillStyle = theme.roles().accent;
			ctx.fillText(`${Math.round(p * 100)}%`, x, y + 5 * dpr);
		}
	});
}

/* the frame: the grid always, the value once the stats say it is heard */
function track_draw(deps: t_tile_deps): void
{
	/* 1. the box, the stats and the clear; too small a box draws nothing */
	const { canvas, ctx, theme } = deps;
	const dpr = deps.surface.dpr();
	const W = canvas.width, H = canvas.height;
	const g = track_geom(canvas, dpr);
	const s = deps.feed.stats();
	const axes = track_axes(s, deps.library);

	ctx.clearRect(0, 0, W, H);
	if (g.radius < 6)
		return;
	/* 2. the grid, then the value on top of it */
	ctx.lineWidth = dpr;
	ctx.strokeStyle = theme.roles().surface2;
	for (const t of [0.5, 1])
		track_ring(ctx, g, t);
	if (s?.heard)
		track_shape(deps, g, axes);
	/* 3. the names */
	track_labels(deps, g, axes, W);
}

/* "play 4" after three plays, "first play" for a track with no plays yet */
function track_header(plays: number, trackid: string | undefined): string
{
	if (plays)
		return `play ${plays + 1}`;
	if (trackid)
		return "first play";
	return "";
}

/* the header word and the numbers line; this tile never warns */
/* " on <tap>" when the library is one tap's plays (it always is on the
 * page), else "" */
function track_on_tap(lib: t_library_view): string
{
	const tap = lib.library().tap;

	return tap ? ` on ${format_escape(tap)}` : "";
}

function track_view(deps: t_tile_deps): t_tile_view
{
	/* 1. this track's plays, the library size and what is playing */
	const info = deps.library.track_info();
	const n = deps.library.library().n;
	const em = track_header(info.plays, deps.player.now().trackid);
	const on = track_on_tap(deps.library);

	/* 2. the one-line numbers in parts: the library (a tap with no plays
	 * yet says so), then the fixed-range note under 5, dropped first */
	const library = n === 0 && on
		? `<i>no plays${on} yet</i>`
		: `<i>library</i> ${n} <i>tracks${on}</i>`;
	const fixed = n < 5 ? "<i>radar uses fixed ranges until 5</i>" : "";

	return { em: [em], nums: [library, fixed], level: 0 };
}

/* the last play: its integrated loudness, tempo and camelot key, or a dash */
function track_last_cell(last: t_track_summary | null): t_cell
{
	if (!last)
		return face_cell("last", "–", "", 2);
	const loud = format_num(last.I ?? NaN);
	const bpm = lib_is_finite(last.bpm) ? `${last.bpm}` : "–";

	const key = last.camelot || "–";

	return face_cell("last", `${loud} · ${bpm} · ${key}`, "", 2);
}

/* the numeric face: the six raw values, the last play, the library size */
function track_cells(s: t_stats, lib: t_library_view): t_cell[]
{
	/* 1. one cell per corner: the raw value and its unit */
	const axes = track_axes(s, lib);
	const cells = axes.map((a) =>
		face_cell(a.name, track_value(a), a.cell_unit, 2));

	/* 2. the last play, then the library size */
	const n = lib.library().n;

	cells.push(track_last_cell(lib.track_info().last));
	cells.push(face_cell("lib", String(n), n >= 5 ? "tracks" : "of 5", 3));
	return cells;
}

/* the hover text: the corner nearest the pointer, its value, its rank */
function track_readout(deps: t_tile_deps, x: number, y: number): string
{
	/* 1. the axis whose corner the pointer's angle is nearest to */
	const g = track_geom(deps.canvas, deps.surface.dpr());
	const axes = track_axes(deps.feed.stats(), deps.library);
	const turn = track_turn(x - g.cx, y - g.cy);
	const k = Math.round(turn / (Math.PI / 3)) % 6;

	/* 2. its value with the unit, then its rank or its fixed range */
	const a = axes[k];
	const head = `${a.name}: ${track_value(a)} ${a.unit}`;
	const p = track_pct(a, deps.library);

	if (lib_is_finite(p))
	{
		const n = deps.library.library().n;
		const rank = Math.round(p * 100);

		return `${head} → higher than ${rank}% of ${n} logged tracks`
			+ track_on_tap(deps.library);
	}
	return `${head} (fixed range ${a.lo}…${a.hi}; `
		+ "percentiles after 5 logged tracks)";
}

/* the track tile: deps_for("track") gives its canvas and read-only views */
export function tile_track_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	const deps = deps_for("track");
	const tile: t_tile = {
		id: "track",
		speed: "slow",
		draw: () => track_draw(deps),
		view: () => track_view(deps),
		cells: (s) => track_cells(s, deps.library),
		readout: (x, y) => track_readout(deps, x, y),
	};

	return [tile];
}
