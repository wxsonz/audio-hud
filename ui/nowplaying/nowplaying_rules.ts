// ui/nowplaying: the pure rules of the capture source and the volume
// compensation.
import type
{
	t_chain, t_chain_app, t_sources,
} from "../../shared/index.ts";
import { lib_is_finite } from "../../lib/index.ts";

/* an app's name in ?only=, lower case; and how many apps it may name */
const ONLY_PATTERN = /^[a-z0-9][a-z0-9 ._-]{0,63}$/;
const ONLY_MAX = 8;

/* the apps of a window's ?only= value, lower case; what is no app's name is
 * dropped (CODE-6: checked where it comes in) */
export function nowplaying_only_apps(text: string): string[]
{
	return text.toLowerCase().split(",")
		.map((name) => name.trim())
		.filter((name) => ONLY_PATTERN.test(name))
		.slice(0, ONLY_MAX);
}

/* tap=track, or tap=apps with the only/except list */
export function nowplaying_source_query(
	tap: string, sources: t_sources): string
{
	if (sources.mode === "all")
		return `tap=${encodeURIComponent(tap)}`;
	const list = encodeURIComponent(sources.apps.join(","));

	return `tap=apps&${sources.mode}=${list}`;
}

/* does the capture include this app stream? */
export function nowplaying_source_has(
	app: { app: string; node: string }, sources: t_sources): boolean
{
	if (sources.mode === "all")
		return true;
	const listed = sources.apps.some(
		(k) => k === app.app.toLowerCase() || k === app.node.toLowerCase());

	return (sources.mode === "only") === listed;
}

/* the playing apps besides Spotify that are mixed into what we measure */
export function nowplaying_mixed_others(
	apps: t_chain_app[], sources: t_sources): string[]
{
	return apps
		.filter((a) => !a.corked)
		.filter((a) => nowplaying_source_has(a, sources))
		.filter((a) => !/spotify/i.test(a.app))
		.map((a) => a.app);
}

/* Spotify's volume is added back only when it is what we measure: playing,
	included, nothing else mixed in, and a volume of at least 1 % */
export function nowplaying_gain_db(
	chain: t_chain | null, playing: boolean, tap: string,
	sources: t_sources): number
{
	/* 1. Spotify's stream must be playing and measured */
	const stream = chain?.stream;

	if (!chain || !stream || stream.corked || !playing)
		return 0;
	if (sources.mode === "all" && tap !== "track")
		return 0;
	/* 2. nothing else mixed in */
	const apps = chain.apps ?? [];
	const spotify = apps.find((a) => /spotify/i.test(a.app));

	if (spotify && !nowplaying_source_has(spotify, sources))
		return 0;
	if (nowplaying_mixed_others(apps, sources).length > 0)
		return 0;
	/* 3. a usable volume */
	if (!lib_is_finite(stream.volumeDb) || !lib_is_finite(stream.volumePct))
		return 0;
	if (stream.volumePct < 1)
		return 0;
	return -stream.volumeDb;
}
