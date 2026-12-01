// ui/playlog: per-track means, the finished-track log post, the library and
// the last play.
// Moved from hud.ts lines 190-194, 326-365, 345-346, 2043-2050, 846-852
// (pct), 774-775. Contract: CONTRACT.md.
import type { t_library_view } from "../../shared/ui_context.ts";
import type
{
	t_lane_json, t_now, t_stats, t_track_summary,
} from "../../shared/index.ts";

export type t_playlog_ctx = { tap: string; gain_db: number };

export type t_summary_input =
{
	now: t_now;
	stats: t_stats;
	means: Record<string, number>;
	listened_s: number;
	played_at: number;
	ctx: t_playlog_ctx;
};

export type t_playlog_deps =
{
	fetch_json: (url: string) => Promise<unknown>;
	post_json: (url: string, body: unknown) => Promise<void>;
	now_ms: () => number;
	on_ghost: (lane: t_lane_json) => void;
	lane_json: () => t_lane_json;
	on_library: () => void;
};

export type t_playlog = t_library_view &
{
	on_stats: (s: t_stats, is_playing: boolean) => void;
	on_track_change: (
		previous: t_now | null, next: t_now, last: t_stats | null,
		ctx: t_playlog_ctx) => void;
	reset_means: () => void;
	refresh_library: () => Promise<void>;
};

export function playlog_create(deps: t_playlog_deps): t_playlog
{
	throw new Error("not built yet");
}

export function playlog_summary(input: t_summary_input): t_track_summary
{
	throw new Error("not built yet");
}
