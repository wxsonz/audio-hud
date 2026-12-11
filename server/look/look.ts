// server/look: the look settings of each place (decisions 014, 015): kept in
// look.json (look.<place>.json for a place other than main), merged on
// PUT /look?place=, and sent to every page, every place's, as the event
// `look`.
import {
	mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync,
} from "node:fs";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";
import { http_json } from "../http/index.ts";
import
{
	LOOK_KEYS, LOOK_VALUE_MAX, PLACE_MAIN, PLACE_PATTERN,
} from "../../shared/index.ts";
import type { t_look_event, t_look_file } from "../../shared/index.ts";

/* the file of another place: look.<place>.json */
const PLACE_FILE = /^look\.([a-z0-9][a-z0-9-]{0,31})\.json$/;

export type t_look_deps =
{
	conf_dir: string;
	/* the SSE event `look`, its JSON text (server/events keeps the latest) */
	publish: (json_text: string) => void;
};

export type t_look = { routes: () => t_route_entry[] };

/* the file of a place: look.json for main, look.<place>.json else */
function look_name(place: string): string
{
	return place === PLACE_MAIN ? "look.json" : `look.${place}.json`;
}

/* JSON text to a value, or null when it is not JSON */
function look_parse(text: string): unknown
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

/* the settings of a parsed value: the keys of LOOK_KEYS with a short string
 * value; null when it is not an object (CODE-6: checked here, at the edge) */
function look_clean(value: unknown): t_look_file | null
{
	/* 1. only an object holds settings */
	if (typeof value !== "object" || value === null || Array.isArray(value))
		return null;
	/* 2. the known keys whose value is a string short enough */
	const all = value as Record<string, unknown>;
	const out: t_look_file = {};

	for (const key of LOOK_KEYS)
	{
		const v = all[key];

		if (typeof v === "string" && v.length <= LOOK_VALUE_MAX)
			out[key] = v;
	}
	return out;
}

/* a place's settings, or null when it has no file or it is not JSON */
function look_read(conf_dir: string, place: string): t_look_file | null
{
	try
	{
		return look_clean(look_parse(
			readFileSync(`${conf_dir}/${look_name(place)}`, "utf8")));
	}
	catch
	{
		return null;
	}
}

/* every place that has settings: main, then the look.<place>.json files */
function look_read_all(conf_dir: string): t_look_event
{
	/* 1. the names of the other places' files */
	const all: t_look_event = {};
	let names: string[] = [];

	try
	{
		names = readdirSync(conf_dir);
	}
	catch
	{
		/* no folder yet: no places */
	}
	/* 2. main and each place that reads as settings */
	const places = [PLACE_MAIN, ...names.flatMap((n) =>
		PLACE_FILE.exec(n)?.[1] ?? [])];

	for (const place of places)
	{
		const look = look_read(conf_dir, place);

		if (look !== null)
			all[place] = look;
	}
	return all;
}

/* the temp file sits in the same folder, so the rename is atomic (TS-9) */
function look_write(conf_dir: string, place: string, look: t_look_file): void
{
	/* 1. the folder, then the temp file */
	const file = `${conf_dir}/${look_name(place)}`;
	const temp = `${file}.tmp`;

	mkdirSync(conf_dir, { recursive: true });
	writeFileSync(temp, JSON.stringify(look, null, 1));
	/* 2. rename replaces the old file in one step */
	renameSync(temp, file);
}

async function look_put(
	deps: t_look_deps, all: t_look_event, req: t_request): Promise<t_reply>
{
	/* 1. check the place and the body at the edge: a bad one is a 400 */
	const place = req.query.get("place") ?? PLACE_MAIN;
	const body = look_clean(look_parse(await req.body()));

	if (!PLACE_PATTERN.test(place) || body === null)
		return http_json(400, { ok: false });
	/* 2. merged over what the place has: a page sends the keys it has */
	const look = { ...(all[place] ?? {}), ...body };

	try
	{
		look_write(deps.conf_dir, place, look);
	}
	catch
	{
		return http_json(500, { ok: false });
	}
	/* 3. every page, the sender too, gets every place's settings */
	all[place] = look;
	deps.publish(JSON.stringify(all));
	return http_json(200, { ok: true });
}

/* read every place's settings once and send them as the latest `look`, {}
 * when there are none (a page that connects gets them in its replay, and
 * sees what its place lacks); then serve PUT /look */
export function look_start(deps: t_look_deps): t_look
{
	const all = look_read_all(deps.conf_dir);

	deps.publish(JSON.stringify(all));
	return {
		routes: () => [
			{
				method: "PUT",
				path: "/look",
				handler: (req) => look_put(deps, all, req),
			},
		],
	};
}
