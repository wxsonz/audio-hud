// server/layout: the saved layouts, read and replaced atomically.
// Moved from server.ts lines 52-53, 531-537. Contract: CONTRACT.md.
import type { t_route_entry } from "../http/index.ts";

export function layout_routes(conf_dir: string): t_route_entry[]
{
	throw new Error("not built yet");
}
