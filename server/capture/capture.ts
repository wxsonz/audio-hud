// server/capture: GET /pcm, the raw PCM of one tap: a sink (track, heard or a
// named one) or an app capture. The Windows branch is server/win.
// Contract: CONTRACT.md. The pure parts are in capture_args.ts.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { t_exec } from "../exec/index.ts";
import type { t_route_entry } from "../http/index.ts";
import { chain_default_sink, chain_list_sinks } from "../chain/index.ts";
import type { t_pcm_headers } from "../../shared/index.ts";
import {
	capture_apps_args, capture_apps_desc, capture_apps_pick,
	capture_desc_header, capture_list, capture_pick_tap,
	capture_pw_record_args, capture_sink_desc,
} from "./capture_args.ts";
import { capture_links_start } from "./capture_links.ts";

/* quantum reads the graph's default quantum now (main passes chain's
 * pw-metadata read); it is asked at each capture, never set */
export type t_capture_deps =
	{ exec: t_exec; quantum: () => Promise<number> };
/* the recorder, as exec.spawn makes it (no import of child_process here) */
type t_child = ReturnType<t_exec["spawn"]>;

/* what a /pcm request needs: the programs, the graph's quantum, and the
 * counter that gives each app capture its own node name */
type t_capture =
	{ exec: t_exec; quantum: () => Promise<number>; apps: number };

type t_stream_opts = {
	headers: t_pcm_headers;
	/* only the app capture needs to know its end (its links stop) */
	on_end?: () => void;
};

export function capture_route(deps: t_capture_deps): t_route_entry
{
	/* 1. the state of this server's captures */
	const cap: t_capture = { ...deps, apps: 0 };

	/* 2. the stream: the handler writes the answer itself */
	return {
		method: "GET",
		path: "/pcm",
		stream: (req, res, url) => capture_serve(cap, req, res, url),
	};
}

/* what a tap name may hold: it is echoed in the x-tap header */
const TAP_TEXT = /^[\x21-\x7e]{1,200}$/;

async function capture_serve(
	cap: t_capture, req: IncomingMessage, res: ServerResponse,
	url: URL): Promise<void>
{
	/* 1. the tap asked for; "track" when none. It goes back in a header,
	 * so only printable ASCII (sink names are) */
	const tap = url.searchParams.get("tap") || "track";

	if (!TAP_TEXT.test(tap))
	{
		res.writeHead(400).end();
		return;
	}
	/* 2. an app capture, or a sink tap */
	if (tap === "apps")
	{
		await capture_serve_apps(cap, req, res, url);
		return;
	}
	await capture_serve_sink(cap, req, res, tap);
}

/* the start of a recorder; a program that cannot start gives null */
function capture_spawn(
	exec: t_exec, cmd: string, args: string[]): t_child | null
{
	try
	{
		return exec.spawn(cmd, args);
	}
	catch
	{
		return null;
	}
}

function capture_headers(
	tap: string, sink: string, desc: string): t_pcm_headers
{
	return {
		"x-tap": tap,
		"x-sink": sink,
		"x-sink-desc": capture_desc_header(desc),
	};
}

/* the answer: the recorder's bytes as they come; each one stops the other */
function capture_stream(
	req: IncomingMessage, res: ServerResponse, rec: t_child,
	opts: t_stream_opts): void
{
	/* 1. the client going away stops the recorder; the recorder exiting or
	 * failing ends the answer. These come first, so a recorder never
	 * outlives an answer that fails below */
	const stop = (): void =>
	{
		opts.on_end?.();
		rec.kill();
	};

	res.on("close", stop);
	req.on("close", stop);
	rec.on("error", () => res.end());
	rec.on("exit", () =>
	{
		opts.on_end?.();
		res.end();
	});
	/* 2. a client that left while the sinks were read gets nothing */
	if (res.destroyed || req.destroyed)
	{
		stop();
		return;
	}
	/* 3. the headers, then the bytes, without Nagle's delay */
	req.socket.setNoDelay(true);
	res.writeHead(200, {
		"content-type": "application/octet-stream",
		"cache-control": "no-store",
		...opts.headers,
	});
	rec.stdout?.pipe(res);
}

async function capture_serve_sink(
	cap: t_capture, req: IncomingMessage, res: ServerResponse,
	tap: string): Promise<void>
{
	/* 1. the sinks as the graph has them now, the default one, and the
	 * quantum it runs at now (PLAN.md rule 1: a later change is followed) */
	const sinks = await chain_list_sinks(cap.exec);
	const def = await chain_default_sink(cap.exec);
	const quantum = await cap.quantum();

	/* 2. which sink is recorded, and the node name of this tap */
	const pick = capture_pick_tap(tap, sinks, def);
	const sink = pick.target ?? def;
	const args = capture_pw_record_args(pick.node, pick.target, quantum);

	/* 3. the recorder, then the answer; a recorder that cannot start is 500 */
	const rec = capture_spawn(cap.exec, "pw-record", args);

	if (rec === null)
	{
		res.writeHead(500).end();
		return;
	}
	capture_stream(req, res, rec, {
		headers: capture_headers(tap, sink, capture_sink_desc(sinks, sink)),
	});
}

async function capture_serve_apps(
	cap: t_capture, req: IncomingMessage, res: ServerResponse,
	url: URL): Promise<void>
{
	/* 1. the apps picked, the quantum now, and this capture's node name */
	const quantum = await cap.quantum();
	const only = capture_list(url.searchParams.get("only"));
	const except = capture_list(url.searchParams.get("except"));

	cap.apps += 1;
	const node = `audio-hud-apps-${cap.apps}`;

	/* 2. the recorder: its node takes no links of its own */
	const rec = capture_spawn(cap.exec, "pw-record",
		capture_apps_args(node, quantum));

	if (rec === null)
	{
		res.writeHead(500).end();
		return;
	}
	/* 3. the answer, and the link manager while the answer is open */
	const open = { value: true };

	capture_stream(req, res, rec, {
		headers: capture_headers("apps", node, capture_apps_desc(only, except)),
		on_end: () =>
		{
			open.value = false;
		},
	});
	capture_links_start({
		exec: cap.exec,
		node,
		pick: capture_apps_pick(only, except),
		alive: () => open.value,
	});
}
