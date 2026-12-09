// ui/lane: the lane's status line. It says in a few words what is wrong with
// the capture or the player, from what the page already knows: the stream
// state of the worker, the chain, the player and the sources. Pure: the page
// passes the values in and writes the result only when it changed.
import type {
	t_chain, t_chain_app, t_now, t_sources,
} from "../../shared/index.ts";
import type { t_stream_state } from "../../shared/ui_context.ts";

/* level "bad" is red (the capture or the device), "info" is yellow, "" none */
export type t_lane_status = { text: string; level: "" | "bad" | "info" };

export type t_status_input = {
	stream: t_stream_state;
	/* null until the first chain event */
	chain: t_chain | null;
	now: t_now;
	sources: t_sources;
	/* sound above the heard threshold came in since the last reset */
	heard: boolean;
};

const NONE: t_lane_status = { text: "", level: "" };

/* does the source choice of "only" take this app stream? */
function status_picked(app: t_chain_app, sources: t_sources): boolean
{
	const listed = sources.apps.some((k) =>
		k === app.app.toLowerCase() || k === app.node.toLowerCase());

	return listed && !app.corked;
}

export function lane_status(input: t_status_input): t_lane_status
{
	/* 1. the capture: stopped and retrying (this covers pw-record that will
	 * not start, a dropped stream and hudcap on Windows), or no output */
	if (input.stream.track === "reconnecting")
		return { text: "no audio: capture stopped, retrying…", level: "bad" };
	if (input.chain?.sink?.name === "")
		return { text: "no audio device", level: "bad" };
	/* 2. the player: sound comes in but no player is on the bus, so the
	 * whole output is measured; or the picked apps are silent while Playing */
	if (!input.now.player && input.heard && input.sources.mode === "all")
		return { text: "player not found: showing all audio", level: "info" };
	const apps = input.chain?.apps ?? [];

	if (input.now.status === "Playing" && input.sources.mode === "only"
		&& input.chain !== null
		&& !apps.some((a) => status_picked(a, input.sources)))
		return {
			text: "picked app not playing: nothing measured", level: "info",
		};
	return NONE;
}
