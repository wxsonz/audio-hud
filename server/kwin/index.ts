// server/kwin: is the HUD window on screen, from KWin and Simple Grid.
// Moved from server.ts lines 121-163, 496-501. Contract: CONTRACT.md.
import type { t_exec } from "../exec/index.ts";
import type { t_route_entry } from "../http/index.ts";

export type t_kwin_deps =
{
	exec: t_exec;
	publish: (name: "vis", json_text: string) => void;
};

export type t_kwin =
{
	recheck: () => void;
	route: () => t_route_entry;
	vis_json: () => string;
};

export function kwin_start(deps: t_kwin_deps): t_kwin
{
	throw new Error("not built yet");
}
