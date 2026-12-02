// server/theme: the terminal scheme and app colours for /theme, and a watch
// that says when a scheme file is rewritten.
import { readFileSync, watch, existsSync } from "node:fs";
import type { FSWatcher } from "node:fs";
import { http_json } from "../http/index.ts";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";
import type { t_theme_reply } from "../../shared/index.ts";

export type t_theme_deps = { cache_dir: string; app_theme_file: string };

/* Spotify's page (tui-hud extension) reads the ANSI palette from here */
const SPOTIFY_ORIGIN = "https://xpui.app.spotify.com";
/* huewire replaces ghostty_colour_sync and writes the same JSON */
const SCHEME_DIRS = ["huewire", "ghostty_colour_sync"];
const SCHEME_FILE = "scheme.json";
const DEBOUNCE_MS = 100;

/* a file that is missing or not JSON is null, never a throw */
function theme_read_json(path: string): unknown
{
	try
	{
		return JSON.parse(readFileSync(path, "utf8"));
	}
	catch
	{
		return null;
	}
}

function theme_answer(deps: t_theme_deps, req: t_request): t_reply
{
	/* 1. the scheme: huewire first, then ghostty_colour_sync */
	const first = theme_read_json(
		`${deps.cache_dir}/${SCHEME_DIRS[0]}/${SCHEME_FILE}`);
	const second = theme_read_json(
		`${deps.cache_dir}/${SCHEME_DIRS[1]}/${SCHEME_FILE}`);
	const ghostty = first ?? second;

	/* 2. the app colours, {} when unreadable */
	const app = theme_read_json(deps.app_theme_file) ?? {};
	const body = { ghostty, app } as t_theme_reply;
	const reply = http_json(200, body);

	/* 3. CORS only for the Spotify origin */
	if (req.headers.origin === SPOTIFY_ORIGIN)
	{
		reply.headers = {
			...reply.headers,
			"access-control-allow-origin": SPOTIFY_ORIGIN,
			vary: "origin",
		};
	}
	return reply;
}

export function theme_route(deps: t_theme_deps): t_route_entry
{
	return {
		method: "GET",
		path: "/theme",
		handler: (req) => theme_answer(deps, req),
		/* the Spotify pane reads the colours from its own origin */
		cross_origin: true,
	};
}

export function theme_watch(
	cache_dir: string, on_change: () => void): () => void
{
	const watchers: FSWatcher[] = [];
	const pending: { timer: NodeJS.Timeout | null } = { timer: null };

	/* a burst of events (write + rename) is one call */
	const fire = (): void =>
	{
		if (pending.timer)
			clearTimeout(pending.timer);
		pending.timer = setTimeout(() =>
		{
			pending.timer = null;
			on_change();
		}, DEBOUNCE_MS);
	};

	/* 1. watch each scheme directory that exists (the file may be replaced
	   by rename, so the directory is watched, not the file) */
	for (const name of SCHEME_DIRS)
	{
		const dir = `${cache_dir}/${name}`;

		if (!existsSync(dir))
			continue;
		try
		{
			const watcher = watch(dir, (_event, file) =>
			{
				if (file === null || String(file) === SCHEME_FILE)
					fire();
			});

			watcher.on("error", () => watcher.close());
			watchers.push(watcher);
		}
		catch
		{
			/* a directory that cannot be watched is left alone */
		}
	}

	/* 2. the stop function: close the watchers and drop a pending call */
	return () =>
	{
		for (const watcher of watchers)
			watcher.close();
		if (pending.timer)
			clearTimeout(pending.timer);
		pending.timer = null;
	};
}
