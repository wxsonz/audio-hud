// ui/nowplaying: the player, the audio chain and the capture source, from
// server events.
import type { t_player_view } from "../../shared/ui_context.ts";
import type
{
	t_chain, t_now, t_sources, t_to_worker,
} from "../../shared/index.ts";
import type { t_store } from "../../lib/index.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import
{
	nowplaying_gain_db, nowplaying_mixed_others, nowplaying_only_apps,
	nowplaying_source_query,
} from "./nowplaying_rules.ts";

export type t_events_source =
{
	addEventListener: (name: string, fn: (e: { data: string }) => void) => void;
};

export type t_nowplaying_deps =
{
	open_events: () => t_events_source;
	post: (msg: t_to_worker) => void;
	store: t_store;
	/* the launcher's ?tap= value, "" when none */
	launcher_tap: string;
	/* the window's ?only= value, "" when none: the apps that are its
	 * sources for good */
	only: string;
	embedded: boolean;
	mark_all: () => void;
	now_ms: () => number;
	on_track_change: (previous: t_now | null, next: t_now) => void;
	on_vis: (on: boolean) => void;
	on_chain_change: () => void;
	on_theme: () => void;
	/* the SSE `update` event, its JSON text (ui/update reads it) */
	on_update: (json_text: string) => void;
	/* the SSE `look` event, its JSON text (ui/look reads it) */
	on_look: (json_text: string) => void;
	/* the SSE `boot` event, its JSON text (ui/update reads it) */
	on_boot: (json_text: string) => void;
};

export type t_nowplaying = t_player_view &
{
	connect: () => void;
	set_tap: (tap: string) => void;
	set_sources: (sources: t_sources) => void;
	restart_source: () => void;
	/* the window's address fixed its sources: set_sources does not change
	 * them */
	sources_locked: () => boolean;
	/* what the layout file keeps: the sources last asked for */
	saved_sources: () => t_sources;
};

/* what the page knows: the player, the chain, the source, the compensation */
type t_state =
{
	now: t_now;
	/* the last now with a track id: what on_track_change gets as previous */
	track: t_now | null;
	chain: t_chain | null;
	tap: string;
	sources: t_sources;
	/* the sources last asked for; the same as `sources` unless locked */
	asked: t_sources;
	ee_active: boolean;
	gain_db: number;
};

/* a JSON object from the wire, or null: a bad event is ignored */
function nowplaying_parse(data: string): Record<string, unknown> | null
{
	try
	{
		const value: unknown = JSON.parse(data);

		if (typeof value !== "object" || value === null)
			return null;
		return value as Record<string, unknown>;
	}
	catch
	{
		return null;
	}
}

/* seconds into the track, advanced since the server read it while Playing */
function nowplaying_track_pos(now: t_now, now_ms: number): number
{
	if (!lib_is_finite(now.position))
		return NaN;
	let pos = now.position;

	if (now.status === "Playing" && lib_is_finite(now.at))
		pos += (now_ms - now.at) / 1000;
	if (lib_is_finite(now.length) && now.length > 0)
		return lib_clamp(pos, 0, now.length);
	return pos;
}

/* CHAIN shows only while Easy Effects has an active stack */
function nowplaying_judge_ee(s: t_state, deps: t_nowplaying_deps): void
{
	const on = !!s.chain?.ee?.active;

	if (on === s.ee_active)
		return;
	s.ee_active = on;
	deps.on_chain_change();
}

/* re-evaluate the compensation; `force` posts it even when unchanged */
function nowplaying_on_chain(
	s: t_state, deps: t_nowplaying_deps, force: boolean): void
{
	const playing = s.now.status === "Playing";
	const want = nowplaying_gain_db(s.chain, playing, s.tap, s.sources);

	nowplaying_judge_ee(s, deps);
	if (!force && Math.abs(want - s.gain_db) <= 0.01)
		return;
	s.gain_db = want;
	deps.post({ t: "gain", db: s.gain_db });
}

/* a now event: a new, non-empty track id starts a new scope */
function nowplaying_on_now(
	s: t_state, deps: t_nowplaying_deps, next: t_now): void
{
	/* 1. is it a new track? */
	const id = next.trackid ?? "";
	const changed = id !== "" && id !== (s.track?.trackid ?? "");
	const previous = s.track;

	s.now = next;
	/* 2. a new track: tell the worker and the log */
	if (changed)
	{
		s.track = next;
		deps.post({ t: "reset" });
		deps.on_track_change(previous, next);
	}
	/* 3. play / pause changes whether the volume compensation applies */
	nowplaying_on_chain(s, deps, false);
}

/* the server repeats `now` every 5 s; a repeat of a paused player (the same
 * fields, only `at` newer) changes nothing, so it must not redraw */
function nowplaying_is_repeat(
	prev: t_now, next: Record<string, unknown>): boolean
{
	if (prev.status === "Playing" || !prev.status)
		return false;
	const a: Record<string, unknown> = { ...prev, at: 0 };
	const b: Record<string, unknown> = { ...next, at: 0 };

	return JSON.stringify(a) === JSON.stringify(b);
}

/* tell the worker to listen again with the current source */
function nowplaying_restart(s: t_state, deps: t_nowplaying_deps): void
{
	const q = nowplaying_source_query(s.tap, s.sources);

	deps.post({ t: "reset" });
	deps.post({ t: "start", q });
	nowplaying_on_chain(s, deps, true);
}

/* open /events and listen for now, chain, vis, theme, update, look, boot */
function nowplaying_connect(s: t_state, deps: t_nowplaying_deps): void
{
	/* 1. the player and the chain */
	const events = deps.open_events();

	events.addEventListener("now", (e) =>
	{
		const now = nowplaying_parse(e.data);

		if (now && nowplaying_is_repeat(s.now, now))
		{
			s.now = now as t_now;
			return;
		}
		deps.mark_all();
		if (now)
			nowplaying_on_now(s, deps, now as t_now);
	});
	events.addEventListener("chain", (e) =>
	{
		const chain = nowplaying_parse(e.data);

		deps.mark_all();
		if (!chain)
			return;
		s.chain = chain as t_chain;
		nowplaying_on_chain(s, deps, false);
	});
	/* 2. the theme, the update note, and the window visibility */
	events.addEventListener("theme", () => deps.on_theme());
	events.addEventListener("update", (e) => deps.on_update(e.data));
	events.addEventListener("look", (e) => deps.on_look(e.data));
	events.addEventListener("boot", (e) => deps.on_boot(e.data));
	/* embedded in Spotify: `vis` is about the standalone window, not this
		one */
	if (deps.embedded)
		return;
	events.addEventListener("vis", (e) =>
	{
		const vis = nowplaying_parse(e.data);

		if (vis)
			deps.on_vis(!!vis.on);
	});
}

export function nowplaying_create(deps: t_nowplaying_deps): t_nowplaying
{
	/* 1. the state: the launcher's tap wins over the saved one, and the
	 * window's own apps are its sources whatever is asked later */
	const only = nowplaying_only_apps(deps.only);
	const locked = only.length > 0;
	const all: t_sources = { mode: "all", apps: [] };
	const s: t_state =
	{
		now: {},
		track: null,
		chain: null,
		tap: deps.launcher_tap || deps.store.get("tap") || "track",
		sources: locked ? { mode: "only", apps: only } : all,
		asked: all,
		ee_active: false,
		gain_db: 0,
	};

	/* 2. the view and the requests */
	return {
		now: () => s.now,
		chain: () => s.chain,
		track_pos_s: () => nowplaying_track_pos(s.now, deps.now_ms()),
		is_playing: () => s.now.status === "Playing",
		ee_active: () => s.ee_active,
		gain_db: () => s.gain_db,
		tap: () => s.tap,
		sources: () => s.sources,
		mixed_others: () =>
			nowplaying_mixed_others(s.chain?.apps ?? [], s.sources),
		apps: () => s.chain?.apps ?? [],
		connect: () => nowplaying_connect(s, deps),
		set_tap: (tap) =>
		{
			s.tap = tap;
			deps.store.set("tap", tap);
			nowplaying_restart(s, deps);
		},
		set_sources: (sources) =>
		{
			s.asked = sources;
			if (!locked)
				s.sources = sources;
			nowplaying_restart(s, deps);
		},
		restart_source: () => nowplaying_restart(s, deps),
		sources_locked: () => locked,
		saved_sources: () => s.asked,
	};
}
