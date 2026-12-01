// server/events: the open SSE streams and the latest payload of each event.
// Moved from server.ts lines 57-62, 487-495. Contract: CONTRACT.md.
import type { t_route_entry } from "../http/index.ts";
import type { t_event_name } from "../../shared/index.ts";

export type t_events =
{
	publish: (name: t_event_name, json_text: string) => void;
	latest: (name: t_event_name) => string | null;
	client_count: () => number;
	on_connect: (fn: () => void) => void;
	route: () => t_route_entry;
};

export function events_create(): t_events
{
	throw new Error("not built yet");
}
