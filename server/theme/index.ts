// server/theme: the terminal scheme and app colours for the page, and a
// signal when they change.
// Moved from server.ts lines 407-415, 26. Contract: CONTRACT.md.
import type { t_route_entry } from "../http/index.ts";

export type t_theme_deps = { cache_dir: string; app_theme_file: string };

export function theme_route(deps: t_theme_deps): t_route_entry
{
	throw new Error("not built yet");
}

export function theme_watch(
	cache_dir: string, on_change: () => void): () => void
{
	throw new Error("not built yet");
}
