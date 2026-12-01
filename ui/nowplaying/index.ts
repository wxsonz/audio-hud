// ui/nowplaying: the player, the audio chain and the capture source, from
// server events.
// Moved from hud.ts lines 158-161, 267-325. Contract: CONTRACT.md.
import type { t_player_view } from "../../shared/ui_context.ts";
import type
{
	t_now, t_sources, t_to_worker,
} from "../../shared/index.ts";
import type { t_store } from "../../lib/index.ts";

export type t_events_source =
{
	addEventListener: (name: string, fn: (e: { data: string }) => void) => void;
};

export type t_nowplaying_deps =
{
	open_events: () => t_events_source;
	post: (msg: t_to_worker) => void;
	store: t_store;
	/* the launcher's ?tap= value, "" when none */
	launcher_tap: string;
	embedded: boolean;
	mark_all: () => void;
	now_ms: () => number;
	on_track_change: (previous: t_now | null, next: t_now) => void;
	on_vis: (on: boolean) => void;
	on_chain_change: () => void;
	on_theme: () => void;
};

export type t_nowplaying = t_player_view &
{
	connect: () => void;
	set_tap: (tap: string) => void;
	set_sources: (sources: t_sources) => void;
	restart_source: () => void;
};

export function nowplaying_create(deps: t_nowplaying_deps): t_nowplaying
{
	throw new Error("not built yet");
}

export function nowplaying_source_query(
	tap: string, sources: t_sources): string
{
	throw new Error("not built yet");
}
