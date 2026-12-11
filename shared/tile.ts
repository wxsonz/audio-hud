// What a tile folder (ui/tile_*) hands to the page: one object per tile id.
// The page (ui/main.ts) builds the list and gives it to ui/schedule,
// ui/hover and ui/faces, so no folder reaches into another (SHAPE-3).
import type { t_stats } from "./analysis.ts";

/* p: 0 = printed on the picture, 1 = headline, 2 = detail, 3 = deep */
export type t_cell = { h: string; p: number };

/* how fast a canvas may redraw: moving things at 60 fps, 10 Hz tiles at 30 */
export type t_speed = "fast" | "slow";

export type t_tile_view =
{
	/* the header words (text) and the one-line numbers (html), each in
	 * parts, the most important first: the page shows the leading parts
	 * that fit, whole. level 0 ok 1 warn 2 alert */
	em: string[];
	nums: string[];
	level: 0 | 1 | 2;
};

export type t_tile =
{
	/* spec radar loud rhythm neck tone bal stereo harm func scale ... */
	id: string;
	speed: t_speed;
	/* draw now; `now_ms` frame time, `dt_s` time since its last draw */
	draw: (now_ms: number, dt_s: number) => void;
	/* header words and one-line numbers (10 Hz, only when stats exist) */
	view: (s: t_stats) => t_tile_view;
	/* the cells of the numeric face, most important first within a priority */
	cells: (s: t_stats) => t_cell[];
	/* hover text for a point on the canvas (device pixels), "" = nothing */
	readout: (x: number, y: number) => string;
};

/* spec, radar and the lane draw and answer hover too, but have no numbers */
export type t_drawer = Pick<t_tile, "id" | "speed" | "draw" | "readout">;
