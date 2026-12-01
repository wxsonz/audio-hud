// ui/lane: the track lane canvas, its per-track arrays, ghost and text.
// Moved from hud.ts lines 187-189, 358-361, 385-395, 914-938, 966-984,
// 1460-1468. Contract: CONTRACT.md.
import type
{
	t_drawer, t_lane, t_lane_json, t_stats,
} from "../../shared/index.ts";
import type
{
	t_player_view, t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";

export type t_lane_deps =
{
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	player: t_player_view;
};

export type t_lane_ui = t_drawer &
{
	add_points: (points: t_lane[]) => void;
	start_track: (length_s: number) => void;
	set_ghost: (lane: t_lane_json | null) => void;
	to_json: () => t_lane_json;
};

export type t_lane_text_input =
{
	stats: t_stats | null;
	player: t_player_view;
	view: t_view_view;
	/* chain facts: quantum, default quantum, xruns, ee state */
	chain_line: string;
	listened_pos: string;
};

export type t_lane_text =
{
	title: string;
	artist: string;
	nums_html: string;
	right_html: string;
};

export function lane_create(deps: t_lane_deps): t_lane_ui
{
	throw new Error("not built yet");
}

export function lane_text(input: t_lane_text_input): t_lane_text
{
	throw new Error("not built yet");
}
