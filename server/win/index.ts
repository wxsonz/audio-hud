// server/win: Windows capture, media controls, apps list and title-bar
// commands.
// Moved from server.ts lines 164-203, 416-437, 523-530. Contract:
// CONTRACT.md.
import type { t_exec } from "../exec/index.ts";
import type { t_route_entry } from "../http/index.ts";

export type t_win_deps =
{
	exec: t_exec;
	publish: (name: "now" | "chain", json_text: string) => void;
	hudcap_path: string;
	repo_dir: string;
};

export type t_win =
{
	routes: () => t_route_entry[];
	refresh: () => void;
};

export function win_start(deps: t_win_deps): t_win
{
	throw new Error("not built yet");
}
