// Types of ui/lane: what the lane needs from the page and what it publishes.
// The text input takes the tempo and the stream status as plain values, so
// lane_text stays pure.
import type {
	t_drawer, t_lane, t_lane_json, t_stats, t_tempo_view,
} from "../../shared/index.ts";
import type {
	t_player_view, t_stream_state, t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";
import type { t_lane_status } from "./lane_status.ts";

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
	/* the update note's html (ui/update), "" when there is none */
	update_html: string;
	/* null until the first stats message */
	stats: t_stats | null;
	/* feed.tempo(): the double-time word */
	tempo: t_tempo_view | null;
	/* feed.stream_status(): the worker's track state and tap point */
	stream: t_stream_state;
	player: t_player_view;
	view: t_view_view;
};

export type t_lane_text =
{
	title: string;
	artist: string;
	nums_html: string;
	right_html: string;
	/* the status line: words and level (ui/lane lane_status) */
	status: t_lane_status;
};
