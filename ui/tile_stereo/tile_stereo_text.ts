// ui/tile_stereo: the words and numbers of the stereo tile: header, one line,
// the numeric face and the hover text. Moved from hud.ts lines 957, 1006-1008,
// 1085-1091 and 1494-1498.
import {
	FMIN, LOG_SPAN, RADAR_BANDS, WIDTH_BANDS,
} from "../../shared/index.ts";
import type { t_cell, t_stats, t_tile_view } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp } from "../../lib/index.ts";
import { face_cell, face_flag } from "../faces/index.ts";
import {
	format_hz, format_num, format_signed, format_word_width,
} from "../format/index.ts";

/* the mono-bass word of the face: the zone under 120 Hz is nearly mono */
export function stereo_bass_word(low_side: number): string
{
	if (low_side < 0.05)
		return "<b>mono bass ✓</b>";
	return "<s>wide bass</s>";
}

/* the header level: 2 for a lost mono or a very wide mix, 1 for some loss */
export function stereo_level(s: t_stats): 0 | 1 | 2
{
	if (!s.heard)
		return 0;
	if (s.monoLoss > 3 || s.side > 0.5)
		return 2;
	if (s.monoLoss > 1.5)
		return 1;
	return 0;
}

export function stereo_view(s: t_stats): t_tile_view
{
	/* 1. the width word and the one-line numbers */
	const em = s.heard ? format_word_width(s.side) : "";
	const nums = `<i>side</i> ${format_num(s.side * 100, 0)}% ` +
		`<i>· corr</i> ${format_signed(s.corr, 2)} ` +
		`<i>· &lt;120</i> ${format_num(s.lowSide * 100, 0)}%`;

	return { em, nums, level: stereo_level(s) };
}

export function stereo_cells(s: t_stats): t_cell[]
{
	/* 1. the scalar cells, most important first */
	const cells: t_cell[] = [
		face_cell("side", `${format_num(s.side * 100, 0)}%`, "", 0),
		face_cell("corr", format_signed(s.corr, 2), "", 1),
		face_cell("mono loss", format_num(s.monoLoss), "dB", 1),
		face_flag(stereo_bass_word(s.lowSide), 1),
		face_cell("L/R", format_signed(s.lr), "dB", 2),
	];

	/* 2. one cell per width band, deep detail */
	cells.push(...s.widthBands.map((v, i) =>
		face_cell(WIDTH_BANDS[i][0], `${format_num(v * 100, 0)}%`, "", 3)));
	return cells;
}

/* "centre" within 3 degrees of the middle, else the angle and its side */
export function stereo_pan_word(deg: number): string
{
	if (Math.abs(deg) < 3)
		return "centre";
	return `${Math.abs(deg).toFixed(0)}° ${deg < 0 ? "L" : "R"}`;
}

/* hover text for a point on the picture: the band under x */
export function stereo_readout(deps: t_tile_deps, x: number, y: number): string
{
	/* 1. the stats, the unsmoothed radar and the band under the pointer */
	const s = deps.feed.stats();
	if (!s)
		return "";
	const radar = deps.feed.radar();
	const w = deps.canvas.width;
	const b = lib_clamp(Math.floor((x / w) * RADAR_BANDS), 0, RADAR_BANDS - 1);
	const deg = (Math.atan2(radar.x[b], radar.y[b]) * 180) / Math.PI;
	const band_hz = FMIN * Math.exp((LOG_SPAN * (b + 0.5)) / RADAR_BANDS);

	/* 2. the words of that band, then the whole mix */
	return `${format_hz(band_hz)}Hz: side ` +
		`${format_num(((1 - radar.y[b]) / 2) * 100, 0)}% · ` +
		`${stereo_pan_word(deg)}` +
		` · whole mix ${format_num(s.side * 100, 0)}% (line) · ` +
		`mono loss ${format_num(s.monoLoss)} dB · ` +
		"shaded = below 120 Hz, keep mono · colour = pan (blue L, magenta R)";
}
