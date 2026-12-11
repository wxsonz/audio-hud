// server/layout: the saved layouts file, read for GET and replaced for PUT.
// The new bytes go to a temp file first: a write cut short keeps the old file.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";
import { http_json } from "../http/index.ts";
import { PLACE_MAIN, PLACE_PATTERN } from "../../shared/index.ts";

/* the file of a place: layout.json for main, layout.<place>.json else */
function layout_name(place: string): string
{
	return place === PLACE_MAIN ? "layout.json" : `layout.${place}.json`;
}

/* the place a request asks for: ?place=, main when absent; null when the
 * name is not a place name (it names a file: checked here, CODE-6) */
function layout_place(req: t_request): string | null
{
	const place = req.query.get("place") ?? PLACE_MAIN;

	return PLACE_PATTERN.test(place) ? place : null;
}

/* the parsed file, or null when there is none or it is not JSON */
function layout_read(conf_dir: string, place: string): unknown
{
	try
	{
		return JSON.parse(
			readFileSync(`${conf_dir}/${layout_name(place)}`, "utf8"));
	}
	catch
	{
		return null;
	}
}

/* the request body, or null when it is not JSON */
function layout_parse(text: string): unknown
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

/* the one check here: a JSON object with a layouts array (CODE-6) */
function layout_is_valid(body: unknown): boolean
{
	if (typeof body !== "object" || body === null)
		return false;
	return "layouts" in body && Array.isArray(body.layouts);
}

/* the temp file sits in the same folder, so the rename is atomic (TS-9) */
function layout_write(conf_dir: string, place: string, text: string): void
{
	/* 1. the folder, then the temp file */
	const file = `${conf_dir}/${layout_name(place)}`;
	const temp = `${file}.tmp`;

	mkdirSync(conf_dir, { recursive: true });
	writeFileSync(temp, text);
	/* 2. rename replaces the old file in one step */
	renameSync(temp, file);
}

function layout_get(conf_dir: string, req: t_request): t_reply
{
	const place = layout_place(req);

	if (place === null)
		return http_json(400, { ok: false });
	return http_json(200, layout_read(conf_dir, place) ?? {});
}

async function layout_put(conf_dir: string, req: t_request): Promise<t_reply>
{
	/* 1. check the body at the edge: anything else is a 400 */
	const place = layout_place(req);
	const body = layout_parse(await req.body());

	if (place === null || !layout_is_valid(body))
		return http_json(400, { ok: false });
	/* 2. a failed write is a 500; the old file was not touched */
	try
	{
		layout_write(conf_dir, place, JSON.stringify(body, null, 1));
	}
	catch
	{
		return http_json(500, { ok: false });
	}
	return http_json(200, { ok: true });
}

export function layout_routes(conf_dir: string): t_route_entry[]
{
	return [
		{
			method: "GET",
			path: "/layout",
			handler: (req) => layout_get(conf_dir, req),
		},
		{
			method: "PUT",
			path: "/layout",
			handler: (req) => layout_put(conf_dir, req),
		},
	];
}
