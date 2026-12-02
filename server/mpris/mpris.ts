// server/mpris: read the player over MPRIS and publish it as `now`. A watch of
// PropertiesChanged and Seeked lines refreshes it; a 5 s poll runs only while a
// client listens.
import type { t_exec } from "../exec/index.ts";
import { exec_watch } from "../exec/index.ts";
import type { t_now } from "../../shared/index.ts";

export type t_mpris_deps =
{
	exec: t_exec;
	publish: (name: "now", json_text: string) => void;
	player_name: string;
	has_clients: () => boolean;
	/* ms since the epoch; the edge defaults to the real clock */
	now_ms?: () => number;
};

export type t_mpris = { refresh: () => void };

/* one MPRIS side: its clock, its read flag, its timers, its partial line */
type t_mpris_state =
{
	deps: t_mpris_deps;
	now_ms: () => number;
	reading: boolean;
	/* a refresh came during a read: read once more after it */
	again: boolean;
	debounce: ReturnType<typeof setTimeout> | null;
	poll: ReturnType<typeof setInterval> | null;
	line_buf: string;
};

type t_dict = Record<string, unknown>;

const PLAYER_PATH = "/org/mpris/MediaPlayer2";
const PLAYER_IFACE = "org.mpris.MediaPlayer2.Player";
const PROPS_IFACE = "org.freedesktop.DBus.Properties";
const DEBOUNCE_MS = 50;
const POLL_MS = 5000;

export function mpris_start(deps: t_mpris_deps): t_mpris
{
	/* 1. the state; the clock defaults to the real one, at this edge */
	const state: t_mpris_state = {
		deps,
		now_ms: deps.now_ms ?? Date.now,
		reading: false,
		again: false,
		debounce: null,
		poll: null,
		line_buf: "",
	};

	/* 2. the watch: a restart drops the partial line and refreshes, as
	   the old respawn did */
	exec_watch(deps.exec, {
		cmd: "gdbus",
		args: ["monitor", "--session", "--dest", deps.player_name,
			"--object-path", PLAYER_PATH],
		on_text: (chunk) => mpris_on_text(state, chunk),
		on_exit: () =>
		{
			state.line_buf = "";
			mpris_schedule(state);
		},
	});

	/* 3. the start-up read; no poll yet, nobody listens */
	void mpris_publish_now(state);

	/* 4. a client's refresh: forced, and it arms the poll */
	return {
		refresh: () =>
		{
			mpris_arm_poll(state);
			void mpris_publish_now(state);
		},
	};
}

export async function mpris_read_now(
	exec: t_exec, player_name: string, now: () => number): Promise<t_now>
{
	/* 1. one GetAll of the player's properties */
	const out = await exec.run("busctl", [
		"--user", "--json=short", "call", player_name, PLAYER_PATH,
		PROPS_IFACE, "GetAll", "s", PLAYER_IFACE]);

	/* 2. the time is read once the answer is in, as the old code did */
	return mpris_parse(out, now());
}

/* the change key: `at` zeroed, and position ignored while Playing */
export function mpris_now_key(n: t_now): string
{
	return JSON.stringify({
		...n,
		at: 0,
		position: n.status === "Playing" ? 0 : n.position,
	});
}

/* a read and its publish; refreshes during one make one more read after it,
 * so a change in that window is not lost */
async function mpris_publish_now(state: t_mpris_state): Promise<void>
{
	/* 1. one read at a time */
	if (state.reading)
	{
		state.again = true;
		return;
	}
	state.reading = true;
	try
	{
		/* 2. every read is published, as the old forced refresh was */
		const n = await mpris_read_now(
			state.deps.exec, state.deps.player_name, state.now_ms);

		state.deps.publish("now", JSON.stringify(n));
	}
	catch
	{
		/* a failed read keeps the last published state */
	}
	finally
	{
		state.reading = false;
	}
	/* 3. the refreshes that came meanwhile, as one read */
	if (state.again)
	{
		state.again = false;
		void mpris_publish_now(state);
	}
}

/* the first change line of a burst starts a 50 ms timer; the rest join it */
function mpris_schedule(state: t_mpris_state): void
{
	if (state.debounce)
		return;
	state.debounce = setTimeout(() =>
	{
		state.debounce = null;
		void mpris_publish_now(state);
	}, DEBOUNCE_MS);
}

/* complete lines only; a property change or a seek means the state moved */
function mpris_on_text(state: t_mpris_state, chunk: string): void
{
	const lines = (state.line_buf + chunk).split("\n");

	state.line_buf = lines.pop() ?? "";
	if (lines.some((l) => /PropertiesChanged|Seeked/.test(l)))
		mpris_schedule(state);
}

/* the 5 s poll: armed by a client's refresh, stopped once none is left */
function mpris_arm_poll(state: t_mpris_state): void
{
	if (state.poll)
		return;
	const poll = setInterval(() => mpris_poll_tick(state), POLL_MS);

	poll.unref();
	state.poll = poll;
}

function mpris_poll_tick(state: t_mpris_state): void
{
	if (state.deps.has_clients())
	{
		void mpris_publish_now(state);
		return;
	}
	if (state.poll)
		clearInterval(state.poll);
	state.poll = null;
}

/* a GetAll answer as busctl prints it, into t_now; the pure part */
function mpris_parse(out: string, at: number): t_now
{
	/* 1. the property dictionary is the first of the answer's data */
	const list = as_dict(parse_json(out)).data;
	const first: unknown = Array.isArray(list) ? list[0] : undefined;

	if (!first || typeof first !== "object")
		return { status: "Stopped", at };
	const props = first as t_dict;

	/* 2. the metadata fields, and the numbers in microseconds */
	const md = as_dict(unwrap(props.Metadata));
	const str = (k: string): string =>
	{
		const v = unwrap(md[k]);

		return typeof v === "string" ? v : "";
	};
	const len = Number(unwrap(md["mpris:length"]));
	const pos = Number(unwrap(props.Position));

	/* 3. the old field order: the golden files pin the published text */
	return {
		player: "spotify",
		status: String(unwrap(props.PlaybackStatus) ?? "Stopped"),
		trackid: str("mpris:trackid"),
		title: str("xesam:title"),
		artist: mpris_artists(unwrap(md["xesam:artist"])),
		album: str("xesam:album"),
		length: Number.isFinite(len) ? len / 1e6 : 0,
		position: Number.isFinite(pos) ? pos / 1e6 : 0,
		at,
		art: str("mpris:artUrl"),
	};
}

/* a list of artists is joined with ", "; a single name is itself */
function mpris_artists(v: unknown): string
{
	if (Array.isArray(v))
		return v.join(", ");
	return typeof v === "string" ? v : "";
}

/* a busctl variant {type, data} is its data; anything else is itself */
function unwrap(v: unknown): unknown
{
	if (v && typeof v === "object" && "data" in v)
		return v.data;
	return v;
}

function as_dict(v: unknown): t_dict
{
	if (v && typeof v === "object" && !Array.isArray(v))
		return v as t_dict;
	return {};
}

function parse_json(text: string): unknown
{
	try
	{
		return JSON.parse(text);
	}
	catch
	{
		return null;
	}
}
