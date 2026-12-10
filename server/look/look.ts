// server/look: the look settings every window shares (decision 014): kept in
// look.json, merged on PUT /look, and sent to every page as the event `look`.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";
import { http_json } from "../http/index.ts";
import { LOOK_KEYS, LOOK_VALUE_MAX } from "../../shared/index.ts";
import type { t_look_file } from "../../shared/index.ts";

const LOOK_NAME = "look.json";

export type t_look_deps =
{
	conf_dir: string;
	/* the SSE event `look`, its JSON text (server/events keeps the latest) */
	publish: (json_text: string) => void;
};

export type t_look = { routes: () => t_route_entry[] };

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

/* the file's settings, or null when there is none or it is not JSON */
function look_read(conf_dir: string): t_look_file | null
{
	try
	{
		return look_clean(
			look_parse(readFileSync(`${conf_dir}/${LOOK_NAME}`, "utf8")));
	}
	catch
	{
		return null;
	}
}

/* the temp file sits in the same folder, so the rename is atomic (TS-9) */
function look_write(conf_dir: string, look: t_look_file): void
{
	/* 1. the folder, then the temp file */
	const file = `${conf_dir}/${LOOK_NAME}`;
	const temp = `${file}.tmp`;

	mkdirSync(conf_dir, { recursive: true });
	writeFileSync(temp, JSON.stringify(look, null, 1));
	/* 2. rename replaces the old file in one step */
	renameSync(temp, file);
}

async function look_put(deps: t_look_deps, req: t_request): Promise<t_reply>
{
	/* 1. check the body at the edge: anything but an object is a 400 */
	const body = look_clean(look_parse(await req.body()));

	if (body === null)
		return http_json(400, { ok: false });
	/* 2. merged over what is saved: a page sends the keys it has */
	const look = { ...(look_read(deps.conf_dir) ?? {}), ...body };

	try
	{
		look_write(deps.conf_dir, look);
	}
	catch
	{
		return http_json(500, { ok: false });
	}
	/* 3. every page, the sender too, gets the merged settings */
	deps.publish(JSON.stringify(look));
	return http_json(200, { ok: true });
}

/* read the saved settings once and send them as the latest `look` (a page
 * that connects later gets them in its replay); then serve PUT /look */
export function look_start(deps: t_look_deps): t_look
{
	const saved = look_read(deps.conf_dir);

	if (saved !== null)
		deps.publish(JSON.stringify(saved));
	return {
		routes: () => [
			{
				method: "PUT",
				path: "/look",
				handler: (req) => look_put(deps, req),
			},
		],
	};
}
