// ui/feed: the latest worker data, its eased copies, and what each message
// makes dirty.
// Moved from hud.ts lines 164-224, 235-265 (message handler), 367-395.
// Contract: CONTRACT.md.
import type
{
	t_cols, t_from_worker, t_lane, t_stats,
} from "../../shared/index.ts";
import type { t_feed_view } from "../../shared/ui_context.ts";

export type t_feed_deps =
{
	now_ms: () => number;
	mark: (ids: string[]) => void;
	on_cols: (cols: t_cols) => void;
	on_lane: (points: t_lane[]) => void;
	on_stats: (s: t_stats) => void;
};

export type t_glide_flags = { tone: boolean; bal: boolean; stereo: boolean };

export type t_feed = t_feed_view &
{
	on_message: (msg: t_from_worker) => void;
	glide_step: (dt_s: number) => t_glide_flags;
	set_offset_ms: (ms: number) => void;
	clear_ee: () => void;
};

export function feed_create(deps: t_feed_deps): t_feed
{
	throw new Error("not built yet");
}
