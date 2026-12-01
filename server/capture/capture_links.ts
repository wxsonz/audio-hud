// server/capture: the link manager of an app capture. Every 2 s the chosen
// apps' output ports are linked into the capture node and stale links are
// removed; nothing is rerouted (CONTRACT.md B7).
import type { t_exec } from "../exec/index.ts";
import type { t_app_pick } from "./capture_args.ts";

export type t_links =
{
	exec: t_exec;
	node: string;
	pick: t_app_pick;
	alive: () => boolean;
};

type t_obj = Record<string, unknown>;
type t_port = { id: number; dir: unknown; props: t_obj };
type t_link = { id: number; info: t_obj };
type t_graph = {
	nodes: Map<number, t_obj>;
	ports: t_port[];
	links: t_link[];
};

const TICK_MS = 2000;
const FIRST_TICK_MS = 300;
const DUMP_TIMEOUT_MS = 6000;
const NODE_TYPE = "PipeWire:Interface:Node";
const PORT_TYPE = "PipeWire:Interface:Port";
const LINK_TYPE = "PipeWire:Interface:Link";

/* a value as an object; anything else is an empty object */
function as_obj(v: unknown): t_obj
{
	if (typeof v !== "object" || v === null || Array.isArray(v))
		return {};
	return v as t_obj;
}

/* the text of pw-dump as a list of objects; anything else is an empty list */
function capture_parse(text: string): unknown
{
	try
	{
		return JSON.parse(text) as unknown;
	}
	catch
	{
		return null;
	}
}

function capture_json_list(text: string): t_obj[]
{
	const value = capture_parse(text);

	if (!Array.isArray(value))
		return [];
	return (value as unknown[]).map(as_obj);
}

/* the graph: nodes by id (their props), then the ports and the links */
function capture_graph(all: t_obj[]): t_graph
{
	/* 1. each object goes to its list, by its type */
	const graph: t_graph = { nodes: new Map(), ports: [], links: [] };

	for (const o of all)
		capture_add(graph, o);
	return graph;
}

function capture_add(graph: t_graph, o: t_obj): void
{
	const info = as_obj(o.info);

	if (typeof o.id !== "number")
		return;
	if (o.type === NODE_TYPE)
		graph.nodes.set(o.id, as_obj(info.props));
	else if (o.type === PORT_TYPE)
		graph.ports.push({ id: o.id, dir: info.direction,
			props: as_obj(info.props) });
	else if (o.type === LINK_TYPE)
		graph.links.push({ id: o.id, info });
}

/* the node id of the capture node, once pw-record has made it */
function capture_me(graph: t_graph, node: string): number | undefined
{
	const hit = [...graph.nodes].find(([, p]) => p["node.name"] === node);

	return hit?.[0];
}

function capture_my_input(
	graph: t_graph, me: number, channel: string): number | undefined
{
	const hit = graph.ports.find((p) => p.props["node.id"] === me
		&& p.dir === "input" && p.props["audio.channel"] === channel);

	return hit?.id;
}

/* the capture's channels: MONO goes to both sides, FL and FR to themselves */
function capture_targets(channel: unknown): string[]
{
	if (channel === "MONO")
		return ["FL", "FR"];
	if (channel === "FL" || channel === "FR")
		return [channel];
	return [];
}

/* a stream that outputs audio, is not one of ours, and the pick takes */
function capture_is_app(props: t_obj, pick: t_app_pick): boolean
{
	const nn = String(props["node.name"] ?? "");

	if (props["media.class"] !== "Stream/Output/Audio")
		return false;
	if (/^(ee_|audio-hud)/.test(nn))
		return false;
	return pick(String(props["application.name"] ?? ""), nn);
}

function capture_is_monitor(v: unknown): boolean
{
	return v === true || v === "true";
}

function capture_out_ports(graph: t_graph, nid: number): t_port[]
{
	return graph.ports.filter((op) => op.props["node.id"] === nid
		&& op.dir === "output"
		&& !capture_is_monitor(op.props["port.monitor"]));
}

/* the wanted links, "outPort>inPort", in the order of the graph */
function capture_wanted(
	graph: t_graph, me: number, pick: t_app_pick): Set<string>
{
	/* 1. the chosen streams, and their output ports, in graph order */
	const want = new Set<string>();

	for (const [nid, props] of graph.nodes)
	{
		if (!capture_is_app(props, pick))
			continue;
		/* 2. each port's channel goes to the capture's input ports */
		for (const op of capture_out_ports(graph, nid))
			capture_want_port(graph, me, op, want);
	}
	return want;
}

function capture_want_port(
	graph: t_graph, me: number, op: t_port, want: Set<string>): void
{
	for (const t of capture_targets(op.props["audio.channel"]))
	{
		const ip = capture_my_input(graph, me, t);

		if (ip !== undefined)
			want.add(`${op.id}>${ip}`);
	}
}

/* the links already running into the capture node: "out>in" -> link id */
function capture_have(graph: t_graph, me: number): Map<string, number>
{
	const have = new Map<string, number>();

	for (const l of graph.links)
	{
		if (l.info["input-node-id"] !== me)
			continue;
		const key = `${l.info["output-port-id"]}>${l.info["input-port-id"]}`;

		have.set(key, l.id);
	}
	return have;
}

/* link the wanted pairs that are missing, then drop the unwanted links */
async function capture_sync(
	exec: t_exec, want: Set<string>, have: Map<string, number>): Promise<void>
{
	/* 1. the missing links */
	for (const k of want)
	{
		if (have.has(k))
			continue;
		const [a, b] = k.split(">");

		await exec.run("pw-link", [a, b]);
	}
	/* 2. the stale ones */
	for (const [k, id] of have)
	{
		if (!want.has(k))
			await exec.run("pw-link", ["-d", String(id)]);
	}
}

/* one sync from a graph read: nothing to do until the capture node exists */
async function capture_sync_once(links: t_links, all: t_obj[]): Promise<void>
{
	/* 1. the capture node, and nothing without it */
	const graph = capture_graph(all);
	const me = capture_me(graph, links.node);

	if (me === undefined)
		return;
	/* 2. what is wanted, what is linked, and the difference */
	const want = capture_wanted(graph, me, links.pick);
	const have = capture_have(graph, me);

	await capture_sync(links.exec, want, have);
}

async function capture_links_tick(links: t_links): Promise<void>
{
	/* 1. a closed capture is no longer followed */
	if (!links.alive())
		return;
	/* 2. read the graph and sync; a graph that changed mid-read is
	 * picked up by the next tick */
	try
	{
		const text = await links.exec.run("pw-dump", [], DUMP_TIMEOUT_MS);

		await capture_sync_once(links, capture_json_list(text));
	}
	catch
	{
		/* graph changed mid-read: next tick */
	}
	/* 3. the next tick, while the capture is open */
	if (links.alive())
		setTimeout(() => void capture_links_tick(links), TICK_MS);
}

/* the first tick shortly after the capture opens; ticks follow while open */
export function capture_links_start(links: t_links): void
{
	setTimeout(() => void capture_links_tick(links), FIRST_TICK_MS);
}
