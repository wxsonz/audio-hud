// server/update: the update check. While a page is connected, at most once a
// day, the server asks GitHub for the latest release; when it is newer than
// this build, every page gets an `update` event. The rules are pure: the store,
// the network and the clock come in through the deps (update_io.ts has the
// real ones). Contract: CONTRACT.md.
import type { t_request, t_reply, t_route_entry } from "../http/index.ts";
import { http_json } from "../http/index.ts";
import type { t_update_info } from "../../shared/index.ts";

/* the GitHub API answer the check reads, and the page the link opens */
export const UPDATE_API =
	"https://api.github.com/repos/wxsonz/audio-hud/releases/latest";
export const UPDATE_PAGE =
	"https://github.com/wxsonz/audio-hud/releases/latest";
export const UPDATE_EVERY_MS = 24 * 60 * 60 * 1000;

/* when the last check was tried (ms epoch), kept across restarts */
export type t_update_store =
{
	last_ms: () => number | null;
	save: (ms: number) => void;
};

export type t_update_deps =
{
	/* false when AUDIO_HUD_NO_UPDATE_CHECK=1 (config) */
	enabled: boolean;
	/* the version in package.json, x.y.z */
	current: string;
	store: t_update_store;
	/* the release's tag_name, or null on any failure */
	fetch_tag: () => Promise<string | null>;
	now_ms: () => number;
	/* the JSON text of a t_update_info, sent to every page */
	publish: (json_text: string) => void;
};

export type t_update =
{
	/* POST /update: the page's setting */
	route: () => t_route_entry;
	/* run on each page connect: a check only when one is due */
	check: () => Promise<void>;
};

/* the setting as it is now, and when the last attempt was made */
type t_update_state =
{
	on: boolean;
	last_ms: number | null;
};

/* a check is due when none was tried, or the last one is a day old */
export function update_due(last_ms: number | null, now_ms: number): boolean
{
	return last_ms === null || now_ms - last_ms >= UPDATE_EVERY_MS;
}

/* "v1.2.0" or "1.2.0" as "1.2.0"; anything else is null */
export function update_version(tag: string): string | null
{
	const m = /^v?(\d+\.\d+\.\d+)$/.exec(tag.trim());

	return m ? m[1] : null;
}

/* is `latest` a higher x.y.z than `current`? numbers, not text */
export function update_newer(latest: string, current: string): boolean
{
	const a = latest.split(".").map(Number);
	const b = current.split(".").map(Number);

	for (let i = 0; i < 3; i++)
	{
		if (a[i] !== b[i])
			return a[i] > b[i];
	}
	return false;
}

/* the tag_name of a GitHub release object, or null */
export function update_tag_of(json_text: string): string | null
{
	try
	{
		const v: unknown = JSON.parse(json_text);
		const tag = typeof v === "object" && v !== null
			? (v as { tag_name?: unknown }).tag_name : undefined;

		return typeof tag === "string" ? tag : null;
	}
	catch
	{
		return null;
	}
}

/* the body of POST /update: {check: boolean}, or null when it is not that */
export function update_setting_of(text: string): boolean | null
{
	try
	{
		const v: unknown = JSON.parse(text);
		const check = typeof v === "object" && v !== null
			? (v as { check?: unknown }).check : undefined;

		return typeof check === "boolean" ? check : null;
	}
	catch
	{
		return null;
	}
}

/* one attempt: remember the time first, so a failing network is not asked
 * again at every connect; publish only a release that is newer */
async function update_run(
	deps: t_update_deps, state: t_update_state): Promise<void>
{
	/* 1. off, or tried within the day: nothing */
	const now = deps.now_ms();

	if (!state.on || !update_due(state.last_ms, now))
		return;
	state.last_ms = now;
	deps.store.save(now);
	/* 2. the answer: a tag that is x.y.z and newer than this build */
	const tag = await deps.fetch_tag();
	const version = tag === null ? null : update_version(tag);

	if (version === null || !update_newer(version, deps.current))
		return;
	const info: t_update_info = { version, url: UPDATE_PAGE };

	deps.publish(JSON.stringify(info));
}

async function update_post(
	deps: t_update_deps, state: t_update_state,
	check: () => Promise<void>, req: t_request): Promise<t_reply>
{
	/* 1. the setting at the edge: anything else is a 400 */
	const on = update_setting_of(await req.body());

	if (on === null)
		return http_json(400, { ok: false });
	/* 2. the page's setting; the env (deps.enabled) always wins. Turning it
	 * on checks now, if one is due */
	state.on = on && deps.enabled;
	if (state.on)
		void check();
	return http_json(200, { ok: true });
}

export function update_start(deps: t_update_deps): t_update
{
	/* 1. the state: the setting from the config, the last attempt from disk */
	const state: t_update_state = {
		on: deps.enabled,
		last_ms: deps.store.last_ms(),
	};
	const check = (): Promise<void> => update_run(deps, state);

	/* 2. the route and the connect check */
	return {
		route: () => ({
			method: "POST",
			path: "/update",
			handler: (req) => update_post(deps, state, check, req),
		}),
		check,
	};
}
