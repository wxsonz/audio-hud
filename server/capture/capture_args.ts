// server/capture: the pw-record argument lists, the tap choice and the app
// pick, as pure functions. Nothing here starts a program (CONTRACT.md B1-B4).
import type { t_sink } from "../chain/index.ts";

export type t_tap_pick = { target: string | null; node: string };
export type t_app_pick = (app: string, node_name: string) => boolean;

const EE_SINK = "easyeffects_sink";

/* every tap records raw f32, stereo, 48 kHz, at the graph's quantum */
function capture_base_args(quantum: number): string[]
{
	return ["--raw", "--format", "f32", "--rate", "48000", "--channels", "2",
		"--latency", String(quantum)];
}

/* a sink tap: the monitor of one sink, or of the default one when no target */
export function capture_pw_record_args(
	tap_node: string, target: string | null, quantum: number): string[]
{
	/* 1. the base format, then the stream node that captures a sink */
	const args = capture_base_args(quantum);
	const props = `{ stream.capture.sink=true node.name=${tap_node} `
		+ `node.description=${tap_node} }`;

	args.push("-P", props);
	/* 2. the target, when there is one; then the output to stdout */
	if (target)
		args.push("--target", target);
	args.push("-");
	return args;
}

/* an app capture: autoconnect off, so only capture_links puts links in */
export function capture_apps_args(node: string, quantum: number): string[]
{
	const props = `{ node.autoconnect=false node.name=${node} `
		+ "node.description=audio-hud-apps }";

	return [...capture_base_args(quantum), "-P", props, "-"];
}

function capture_track_target(sinks: t_sink[], def: string): string
{
	const has_ee = sinks.some((s) => s.name === EE_SINK);

	return has_ee ? EE_SINK : def;
}

/* which node and target a sink tap uses: track, heard, or a named sink */
export function capture_pick_tap(
	tap: string, sinks: t_sink[], def: string): t_tap_pick
{
	if (tap === "heard")
		return { target: null, node: "audio-hud-heard" };
	if (tap === "track")
		return {
			target: capture_track_target(sinks, def),
			node: "audio-hud-track",
		};
	return { target: tap, node: "audio-hud-custom" };
}

/* the description of a sink for the answer, or its name when unknown */
export function capture_sink_desc(sinks: t_sink[], name: string): string
{
	const hit = sinks.find((s) => s.name === name);
	const desc = hit?.description;

	if (typeof desc === "string")
		return desc;
	return name;
}

/* a comma list from the query (only=a,b), lower case, empty items dropped */
export function capture_list(text: string | null): string[]
{
	return (text ?? "").toLowerCase().split(",").map((x) => x.trim())
		.filter(Boolean);
}

/* the apps a tap takes: only= the named ones, else all but except= */
export function capture_apps_pick(only: string[], except: string[]): t_app_pick
{
	return (app, node_name) =>
	{
		const keys = [app.toLowerCase(), node_name.toLowerCase()];

		if (only.length)
			return keys.some((k) => only.includes(k));
		return !keys.some((k) => except.includes(k));
	};
}

/* the description an app tap answers with: which apps it takes */
export function capture_apps_desc(only: string[], except: string[]): string
{
	if (only.length)
		return `only ${only.join(", ")}`;
	if (except.length)
		return `all apps but ${except.join(", ")}`;
	return "all apps";
}

/* URI-encoded, with %20 left as a plain space (the header format) */
export function capture_desc_header(desc: string): string
{
	return encodeURIComponent(desc).replace(/%20/g, " ");
}
