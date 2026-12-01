// server/events: the open SSE streams and the latest payload of each event.
// Contract: CONTRACT.md. Moved from server.ts lines 57-62 and 487-495.
import type { ServerResponse } from "node:http";
import type { t_route_entry } from "../http/index.ts";
import type { t_event_name } from "../../shared/index.ts";

/* the replay on connect: the latest of each name that exists, in this order */
const REPLAY_ORDER: readonly t_event_name[] = ["now", "chain", "vis", "theme"];
/* a comment every 15 s keeps the streams open through idle proxies */
const PING_MS = 15000;

export type t_events =
{
	publish: (name: t_event_name, json_text: string) => void;
	latest: (name: t_event_name) => string | null;
	client_count: () => number;
	on_connect: (fn: () => void) => void;
	route: () => t_route_entry;
};

/* what the streams need between calls; created once by events_create */
type t_events_state =
{
	clients: Set<ServerResponse>;
	latest: Map<t_event_name, string>;
	connect_hooks: (() => void)[];
	/* running only while at least one client is connected (idle costs zero) */
	ping_timer: ReturnType<typeof setInterval> | null;
};

function events_frame(name: t_event_name, data: string): string
{
	return `event: ${name}\ndata: ${data}\n\n`;
}

/* a client whose write throws is gone: drop it, the others still get it */
function events_send(
	state: t_events_state, res: ServerResponse, text: string): void
{
	try
	{
		res.write(text);
	}
	catch
	{
		events_drop(state, res);
	}
}

/* close and a failed write can both drop one client: the 2nd is a no-op */
function events_drop(state: t_events_state, res: ServerResponse): void
{
	if (!state.clients.delete(res))
		return;
	if (state.clients.size === 0)
		events_ping_stop(state);
}

function events_ping_start(state: t_events_state): void
{
	if (state.ping_timer !== null)
		return;
	state.ping_timer = setInterval(() => events_ping_all(state), PING_MS);
	state.ping_timer.unref();
}

function events_ping_stop(state: t_events_state): void
{
	if (state.ping_timer === null)
		return;
	clearInterval(state.ping_timer);
	state.ping_timer = null;
}

function events_ping_all(state: t_events_state): void
{
	for (const res of [...state.clients])
		events_send(state, res, ": ping\n\n");
}

function events_publish(
	state: t_events_state, name: t_event_name, json_text: string): void
{
	/* 1. remember it for the replay of later clients; 2. send it now */
	state.latest.set(name, json_text);
	const frame = events_frame(name, json_text);
	for (const res of [...state.clients])
		events_send(state, res, frame);
}

/* GET /events: hello, join the set, replay the latest, then the hooks */
function events_connect(state: t_events_state, res: ServerResponse): void
{
	/* 1. the stream headers, then join the set (the first starts the ping) */
	res.writeHead(200, {
		"content-type": "text/event-stream",
		"cache-control": "no-store",
		connection: "keep-alive",
	});
	state.clients.add(res);
	events_ping_start(state);
	res.on("close", () => events_drop(state, res));
	events_send(state, res, ": hi\n\n");
	/* 2. the latest of each name that exists */
	for (const name of REPLAY_ORDER)
	{
		const text = state.latest.get(name);
		if (text !== undefined)
			events_send(state, res, events_frame(name, text));
	}
	/* 3. owners that refresh on demand run after the replay */
	for (const fn of state.connect_hooks)
		fn();
}

function events_route(state: t_events_state): t_route_entry
{
	return {
		method: "GET",
		path: "/events",
		stream: (_req, res) => events_connect(state, res),
	};
}

export function events_create(): t_events
{
	/* 1. the state; 2. the object the server holds, each method bound to it */
	const state: t_events_state = {
		clients: new Set(),
		latest: new Map(),
		connect_hooks: [],
		ping_timer: null,
	};
	return {
		publish: (name, json_text) => events_publish(state, name, json_text),
		latest: (name) => state.latest.get(name) ?? null,
		client_count: () => state.clients.size,
		on_connect: (fn) =>
		{
			state.connect_hooks.push(fn);
		},
		route: () => events_route(state),
	};
}
