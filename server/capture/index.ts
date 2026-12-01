// server/capture: the /pcm stream of a tap, and the app link manager.
// Moved from server.ts lines 258-298, 416-420 (non-Windows part), 438-486.
// Contract: CONTRACT.md.
import type { t_exec } from "../exec/index.ts";
import type { t_route_entry } from "../http/index.ts";

export type t_capture_deps = { exec: t_exec; quantum: number };

export function capture_route(deps: t_capture_deps): t_route_entry
{
	throw new Error("not built yet");
}

export function capture_pw_record_args(
	tap_node: string, target: string | null, quantum: number): string[]
{
	throw new Error("not built yet");
}
