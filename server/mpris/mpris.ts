// server/mpris: read the chosen player over MPRIS and publish it as `now`.
// The player is Spotify when it is on the bus, else one that is Playing, else
// the first MPRIS name listed. A watch of PropertiesChanged and Seeked lines
// refreshes it; a 5 s poll and a 3 s re-pick run only while a client listens.
import type { t_exec } from "../exec/index.ts";
import { exec_watch } from "../exec/index.ts";
import type { t_now } from "../../shared/index.ts";

export type t_mpris_deps =
{
	exec: t_exec;
	publish: (name: "now", json_text: string) => void;
	/* the Spotify bus name: preferred when listed, and the fallback when the
	   bus lists no player at all */
	player_name: string;
	has_clients: () => boolean;
	/* ms since the epoch; the edge defaults to the real clock */
	now_ms?: () => number;
};

export type t_mpris = { refresh: () => void };

/* one MPRIS side: its clock, its chosen player, its read flag, its timers,
 * its partial line */
type t_mpris_state =
{
	deps: t_mpris_deps;
	now_ms: () => number;
	/* the bus name read and watched now */
	chosen: string;
	stop_watch: (() => void) | null;
	reading: boolean;
	/* a refresh came during a read: read once more after it */
	again: boolean;
	debounce: ReturnType<typeof setTimeout> | null;
	poll: ReturnType<typeof setInterval> | null;
	pick: ReturnType<typeof setInterval> | null;
	line_buf: string;
};

/* the pure choice: its inputs are read by the edge of mpris_pick */
type t_choice =
{
	names: string[];
	playing: string[];
	current: string;
	spotify: string;
};

type t_dict = Record<string, unknown>;

const PLAYER_PATH = "/org/mpris/MediaPlayer2";
const PLAYER_IFACE = "org.mpris.MediaPlayer2.Player";
const PROPS_IFACE = "org.freedesktop.DBus.Properties";
const BUS_PREFIX = "org.mpris.MediaPlayer2.";
const DEBOUNCE_MS = 50;
const POLL_MS = 5000;
/* a player that starts playing is picked up within a few seconds */
const PICK_MS = 3000;

export function mpris_start(deps: t_mpris_deps): t_mpris
{
	/* 1. the state; Spotify's name is the choice until a client asks */
	const state: t_mpris_state = {
		deps,
		now_ms: deps.now_ms ?? Date.now,
		chosen: deps.player_name,
		stop_watch: null,
		reading: false,
		again: false,
		debounce: null,
		poll: null,
		pick: null,
		line_buf: "",
	};

	/* 2. the watch on Spotify's name, as before any choice existed */
	mpris_watch(state);

	/* 3. the start-up read; no timers yet, nobody listens */
	void mpris_publish_now(state);

	/* 4. a client's refresh: choose again, read, and arm the timers */
	return {
		refresh: () =>
		{
			mpris_arm_timers(state);
			void mpris_refresh_now(state);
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
	return mpris_parse(out, now(), player_name);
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

/* a client's refresh: choose again, then read and publish, forced */
async function mpris_refresh_now(state: t_mpris_state): Promise<void>
{
	/* 1. choose again; a change moves the watch */
	await mpris_repick(state);
	/* 2. then read the chosen player and publish, as a refresh always did */
	await mpris_publish_now(state);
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
			state.deps.exec, state.chosen, state.now_ms);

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

/* the watch of the chosen player; a new one replaces the old, whose exit is
 * not news; a restart drops the partial line, as the old respawn did */
function mpris_watch(state: t_mpris_state): void
{
	/* 1. the old watch goes first: its child is killed */
	state.stop_watch?.();
	state.line_buf = "";
	/* 2. gdbus watches the chosen name's object */
	state.stop_watch = exec_watch(state.deps.exec, {
		cmd: "gdbus",
		args: ["monitor", "--session", "--dest", state.chosen,
			"--object-path", PLAYER_PATH],
		on_text: (chunk) => mpris_on_text(state, chunk),
		on_exit: () =>
		{
			state.line_buf = "";
			mpris_schedule(state);
		},
	});
}

/* the player is chosen again; a change moves the watch and reports it */
async function mpris_repick(state: t_mpris_state): Promise<boolean>
{
	const name = await mpris_pick(state);

	if (name === state.chosen)
		return false;
	state.chosen = name;
	mpris_watch(state);
	return true;
}

/* the bus names are listed, then the choice is made from them and from who
 * is Playing; no names listed means the Spotify name, as before */
async function mpris_pick(state: t_mpris_state): Promise<string>
{
	/* 1. the names on the bus; a failed ListNames lists none */
	const spotify = state.deps.player_name;
	const out = await state.deps.exec.run("busctl", [
		"--user", "--json=short", "call", "org.freedesktop.DBus",
		"/org/freedesktop/DBus", "org.freedesktop.DBus", "ListNames"]);
	const names = mpris_parse_names(out);

	/* 2. Spotify on the bus, or nothing listed: nobody else is read */
	const current = state.chosen;

	if (names.length === 0 || names.includes(spotify))
		return mpris_choose({ names, playing: [], current, spotify });

	/* 3. who is Playing, one read each */
	const playing = await mpris_playing(state.deps.exec, names);

	return mpris_choose({ names, playing, current, spotify });
}

/* the names among `names` whose PlaybackStatus is Playing, in their order */
async function mpris_playing(exec: t_exec, names: string[]): Promise<string[]>
{
	const playing: string[] = [];

	for (const name of names)
	{
		const n = await mpris_read_now(exec, name, () => 0);

		if (n.status === "Playing")
			playing.push(name);
	}
	return playing;
}

/* the pure choice: Spotify when it is listed; else the first Playing player;
 * else the one already chosen while it is still listed; else the first name.
 * Keeping the current one avoids flipping between two paused players. */
function mpris_choose(c: t_choice): string
{
	const [first_playing] = c.playing;

	if (c.names.length === 0 || c.names.includes(c.spotify))
		return c.spotify;
	if (first_playing !== undefined)
		return first_playing;
	if (c.names.includes(c.current))
		return c.current;
	return c.names[0] ?? c.spotify;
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

/* the 5 s poll and the 3 s re-pick: armed together by a client's refresh,
 * stopped together once no client is left */
function mpris_arm_timers(state: t_mpris_state): void
{
	if (state.poll)
		return;
	state.poll = mpris_every(() => mpris_poll_tick(state), POLL_MS);
	state.pick = mpris_every(() => mpris_pick_tick(state), PICK_MS);
}

function mpris_every(
	tick: () => void, ms: number): ReturnType<typeof setInterval>
{
	const timer = setInterval(tick, ms);

	timer.unref();
	return timer;
}

function mpris_stop_timers(state: t_mpris_state): void
{
	if (state.poll)
		clearInterval(state.poll);
	if (state.pick)
		clearInterval(state.pick);
	state.poll = null;
	state.pick = null;
}

function mpris_poll_tick(state: t_mpris_state): void
{
	if (state.deps.has_clients())
	{
		void mpris_publish_now(state);
		return;
	}
	mpris_stop_timers(state);
}

/* a re-pick that changes the player publishes its state at once */
function mpris_pick_tick(state: t_mpris_state): void
{
	if (!state.deps.has_clients())
	{
		mpris_stop_timers(state);
		return;
	}
	void mpris_repick(state).then((changed) =>
	{
		if (changed)
			void mpris_publish_now(state);
	});
}

/* a ListNames answer as busctl prints it: one array of names; only the MPRIS
 * names are players. A GetAll answer or a failure has no such array. */
function mpris_parse_names(out: string): string[]
{
	const list = as_dict(parse_json(out)).data;
	const names: unknown = Array.isArray(list) ? list[0] : undefined;

	if (!Array.isArray(names))
		return [];
	return names.filter((n): n is string =>
		typeof n === "string" && n.startsWith(BUS_PREFIX));
}

/* the player's name in `now`: its bus name without the prefix, up to the next
 * dot, so org.mpris.MediaPlayer2.firefox.instance9 is "firefox" */
function mpris_short_name(bus_name: string): string
{
	const rest = bus_name.startsWith(BUS_PREFIX)
		? bus_name.slice(BUS_PREFIX.length)
		: bus_name;

	return rest.split(".")[0] ?? rest;
}

/* a GetAll answer as busctl prints it, into t_now; the pure part */
function mpris_parse(out: string, at: number, player_name: string): t_now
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
		player: mpris_short_name(player_name),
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
