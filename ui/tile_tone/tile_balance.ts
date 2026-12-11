// ui/tile_tone: the balance tile. The eight tonal bands against pink, each
// with the library's median as a tick. Contract: CONTRACT.md.
import {
	BAL, type t_cell, type t_stats, type t_tile, type t_tile_view,
} from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import { face_cell } from "../faces/index.ts";
import { format_hz, format_signed } from "../format/index.ts";

/* the names on a narrow tile, one per band of BAL */
const SHORT_NAMES = ["su", "ba", "mu", "bx", "hk", "pr", "si", "ai"];
/* bars reach 12 dB; the words of level change at 6 and 9 dB */
const BAR_DB = 12;
const WARN_DB = 6;
const ALERT_DB = 9;
/* a deviation over this is named in the header numbers */
const NOTE_DB = 3;
/* the header lists at most this many deviations */
const TOP_N = 3;
/* the label row under the bars, and the gap above it (or without labels) */
const LABEL_H_PX = 12;
const LABEL_GAP_PX = 12;
const PLAIN_GAP_PX = 2;
/* a name is shortened when it does not fit its slot: 6 px a char, 4 px pad */
const CHAR_PX = 6;
const NAME_PAD_PX = 4;
/* a value is written with its sign and a decimal when the slot is this wide */
const VALUE_SLOT_PX = 26;
/* the height of a value's text, css px (its font is 9 px) */
const VALUE_PX = 9;

/* the geometry and the state one draw of the bars reads */
type t_bal_frame =
{
	deps: t_tile_deps;
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	dpr: number;
	roles: Record<string, string>;
	heard: boolean;
	labels: boolean;
	mid: number;
	half: number;
	slot: number;
};

/* one band as drawn: what it measured, what it shows, its library median */
type t_bal_bar =
{
	b: number;
	name: string;
	dev: number;
	shown: number;
	median: number;
};

/* the geometry of one frame: the centre line, the half height, the slot */
function tile_tone_bal_frame(deps: t_tile_deps, heard: boolean): t_bal_frame
{
	/* 1. the sizes: device pixels, the canvas and the label row */
	const dpr = deps.surface.dpr();
	const w = deps.canvas.width;
	const h = deps.canvas.height;
	const labels = deps.carries_values("bal");
	const mid = (h - LABEL_H_PX * dpr) / 2;
	const gap = labels ? LABEL_GAP_PX : PLAIN_GAP_PX;
	/* 2. the frame: the colours and the bar geometry */
	return {
		deps,
		ctx: deps.ctx,
		w,
		h,
		dpr,
		roles: deps.theme.roles(),
		heard,
		labels,
		mid,
		half: mid - gap * dpr,
		slot: w / BAL.length,
	};
}

/* the centre line (pink) and the rules at -6 and +6 dB */
function tile_tone_bal_grid(f: t_bal_frame): void
{
	const rule = Math.max(1, f.dpr * 0.5);

	f.ctx.fillStyle = f.roles.surface2;
	f.ctx.fillRect(0, Math.round(f.mid), f.w, Math.max(1, f.dpr));
	f.ctx.fillStyle = f.roles.surface1;
	for (const v of [-WARN_DB, WARN_DB])
	{
		const y = f.mid - (v / BAR_DB) * f.half;

		f.ctx.fillRect(0, Math.round(y), f.w, rule);
	}
}

/* the bar colour: bad above 9 dB, warn above 6, else subtle */
function tile_tone_bal_colour(f: t_bal_frame, a: number): string
{
	if (a > ALERT_DB)
		return f.deps.theme.bad();
	if (a > WARN_DB)
		return f.deps.theme.warn();
	return f.deps.theme.rgba(f.roles.subtle, 0.75);
}

/* where the library median's tick is drawn; NaN without a median */
function tile_tone_bal_median_y(f: t_bal_frame, bar: t_bal_bar): number
{
	return f.mid - (lib_clamp(bar.median, -BAR_DB, BAR_DB) / BAR_DB) * f.half;
}

/* The edge of the value's text nearest the centre line: just past the end
 * of a bar len long (negative when it points down), or just past the
 * median's tick when the tick would run through the text there. */
function tile_tone_bal_value_y(
	f: t_bal_frame, bar: t_bal_bar, len: number): number
{
	const out = bar.shown >= 0 ? -1 : 1;
	const y = f.mid - len + out * f.dpr;
	const tick = tile_tone_bal_median_y(f, bar);
	const past = (tick - y) * out;

	if (past >= -2 * f.dpr && past <= (VALUE_PX + 2) * f.dpr)
		return tick + out * 3 * f.dpr;
	return y;
}

/* the value of a bar: signed, one decimal when the slot is wide enough */
function tile_tone_bal_value(
	f: t_bal_frame, bar: t_bal_bar, col: string, len: number): void
{
	const c = f.ctx;
	const wide = f.slot >= VALUE_SLOT_PX * f.dpr;
	const text = wide ? format_signed(bar.dev) : format_signed(bar.dev, 0);

	c.fillStyle = Math.abs(bar.dev) > WARN_DB ? col : f.roles.fg;
	c.textBaseline = bar.shown >= 0 ? "bottom" : "top";
	c.fillText(text, bar.b * f.slot + f.slot / 2,
		tile_tone_bal_value_y(f, bar, len));
	c.textBaseline = "bottom";
}

/* the library median of the band: a thin tick across its bar */
function tile_tone_bal_median(
	f: t_bal_frame, bar: t_bal_bar, x: number, w: number): void
{
	const y = tile_tone_bal_median_y(f, bar);

	f.ctx.fillStyle = f.roles.fg;
	f.ctx.fillRect(x - 2 * f.dpr, y, w + 4 * f.dpr, Math.max(1, f.dpr));
}

/* the name under the bar: shortened when the slot is too narrow for it */
function tile_tone_bal_name(f: t_bal_frame, bar: t_bal_bar, col: string): void
{
	const a = Math.abs(bar.dev);
	const need = bar.name.length * CHAR_PX * f.dpr + NAME_PAD_PX * f.dpr;
	const text = f.slot < need ? SHORT_NAMES[bar.b] : bar.name;

	f.ctx.fillStyle = a > WARN_DB ? col : f.roles.muted;
	f.ctx.fillText(text, bar.b * f.slot + f.slot / 2, f.h);
}

/* one band: its bar, its value, its library median and its name */
function tile_tone_bal_bar(f: t_bal_frame, bar: t_bal_bar): void
{
	/* 1. the bar, clamped to +-12 dB, growing from the centre line */
	const a = Math.abs(bar.dev);
	const col = tile_tone_bal_colour(f, a);
	const len = (lib_clamp(bar.shown, -BAR_DB, BAR_DB) / BAR_DB) * f.half;
	const x = bar.b * f.slot + f.slot * 0.22;
	const w = f.slot * 0.56;

	f.ctx.fillStyle = col;
	f.ctx.fillRect(x, bar.shown >= 0 ? f.mid - len : f.mid, w, Math.abs(len));
	/* 2. the value on the bar when the tile is wide or the band is notable */
	const wide = f.slot >= VALUE_SLOT_PX * f.dpr;

	if (f.labels && f.heard && (wide || a >= NOTE_DB))
		tile_tone_bal_value(f, bar, col, len);
	/* 3. the library median, when there is one */
	if (lib_is_finite(bar.median))
		tile_tone_bal_median(f, bar, x, w);
	/* 4. the name */
	tile_tone_bal_name(f, bar, col);
}

/* the eight bars, the centre line and the labels of one frame */
function tile_tone_bal_draw(deps: t_tile_deps): void
{
	/* 1. the frame and the empty picture: the centre line and the rules */
	const s = deps.feed.stats();
	const f = tile_tone_bal_frame(deps, s !== null && s.heard);

	f.ctx.clearRect(0, 0, f.w, f.h);
	tile_tone_bal_grid(f);
	/* 2. the label font, then one bar per band */
	f.ctx.font = deps.surface.font(9);
	f.ctx.textAlign = "center";
	f.ctx.textBaseline = "bottom";
	const shown = f.heard ? deps.feed.balance_display() : BAL.map(() => 0);
	const dev = s === null || !s.heard ? BAL.map(() => 0) : s.bal;
	const medians = deps.library.balance_medians();

	for (let b = 0; b < BAL.length; b++)
	{
		tile_tone_bal_bar(f, {
			b,
			name: BAL[b][0],
			dev: dev[b],
			shown: shown[b],
			median: medians === null ? NaN : medians[b],
		});
	}
}

/* the hot word of a band: the one above +6 dB, the one below -6, or none */
function tile_tone_bal_word(d: number, hot: string, cold: string): string
{
	if (d > WARN_DB)
		return hot;
	if (d < -WARN_DB)
		return cold;
	return "";
}

/* the header words: the hot word of every band past 6 dB, in band order */
function tile_tone_bal_words(bal: number[]): string[]
{
	const words = BAL.map(([, , , hot, cold], b) =>
		tile_tone_bal_word(bal[b], hot, cold));

	return words.filter((w) => w !== "");
}

/* the largest deviations over 3 dB, biggest first, as name and value */
function tile_tone_bal_top(bal: number[]): string[]
{
	const notable = BAL.map(([name], b) => ({ name, d: bal[b] }))
		.filter((r) => Math.abs(r.d) > NOTE_DB);

	notable.sort((p, q) => Math.abs(q.d) - Math.abs(p.d));
	return notable
		.slice(0, TOP_N)
		.map((r) => `<i>${r.name}</i> ${format_signed(r.d)}`);
}

/* level 2 when the largest deviation is over 9 dB, 1 over 6, else 0 */
function tile_tone_bal_level(bal: number[]): 0 | 1 | 2
{
	const worst = Math.max(...bal.map(Math.abs));

	if (worst > ALERT_DB)
		return 2;
	if (worst > WARN_DB)
		return 1;
	return 0;
}

/* header: the hot words or "even"; numbers: the top deviations; a level */
function tile_tone_bal_view(s: t_stats): t_tile_view
{
	/* 1. nothing heard: no header, no numbers */
	if (!s.heard)
		return { em: [], nums: [], level: 0 };
	/* 2. the header words, or even when no band is hot */
	const words = tile_tone_bal_words(s.bal);
	const em = words.length > 0 ? words : ["even"];
	/* 3. the numbers: the top deviations, or a line saying all is within 3 */
	const top = tile_tone_bal_top(s.bal);
	const nums = top.length > 0 ? top : ["<i>within ±3 dB of pink</i>"];

	return { em, nums, level: tile_tone_bal_level(s.bal) };
}

/* the cell's emphasis: underlined past 9 dB, struck past 6 dB */
function tile_tone_bal_emphasis(a: number, v: string): string
{
	if (a > ALERT_DB)
		return `<u>${v}</u>`;
	if (a > WARN_DB)
		return `<s>${v}</s>`;
	return v;
}

/* one band's face cell: its value, and its library median as the unit */
function tile_tone_bal_cell(name: string, d: number, median: number): t_cell
{
	const v = tile_tone_bal_emphasis(Math.abs(d), format_signed(d));
	const unit = lib_is_finite(median) ? `/${format_signed(median, 0)}` : "";

	return face_cell(name, v, unit, 0);
}

/* the numeric face: one cell per band, at priority 0 (on the picture) */
function tile_tone_bal_cells(deps: t_tile_deps, s: t_stats): t_cell[]
{
	const medians = deps.library.balance_medians();

	return BAL.map(([name], b) =>
		tile_tone_bal_cell(name, s.bal[b],
			medians === null ? NaN : medians[b]));
}

/* hover text: the band under the pointer, its level, its words and median */
function tile_tone_bal_readout(deps: t_tile_deps, x: number): string
{
	/* 1. nothing to say without stats */
	const s = deps.feed.stats();

	if (s === null)
		return "";
	/* 2. the band under the pointer */
	const b = lib_clamp(
		Math.floor((x / deps.canvas.width) * BAL.length), 0, BAL.length - 1);
	const [name, lo, hi, hot, cold] = BAL[b];
	const medians = deps.library.balance_medians();
	const median = medians === null ? NaN : medians[b];
	/* 3. the text: the band, its deviation, the two words, the median */
	const text = `${name} ${format_hz(lo)}–${format_hz(hi)} Hz: `
		+ `${format_signed(s.bal[b])} dB vs the mix's per-octave mean — `
		+ `"${hot}" above +6, "${cold}" below −6`;

	if (lib_is_finite(median))
		return `${text} · your median ${format_signed(median)}`;
	return text;
}

/* the balance tile the page draws: slow, from the deps the page gives it */
export function tile_tone_bal_make(deps: t_tile_deps): t_tile
{
	return {
		id: "bal",
		speed: "slow",
		draw: () => tile_tone_bal_draw(deps),
		view: (s) => tile_tone_bal_view(s),
		cells: (s) => tile_tone_bal_cells(deps, s),
		readout: (x) => tile_tone_bal_readout(deps, x),
	};
}
