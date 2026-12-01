// server/layout: the saved layouts file, read for GET and replaced for PUT.
// The new bytes go to a temp file first: a write cut short keeps the old file.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";
import { http_json } from "../http/index.ts";

const LAYOUT_NAME = "layout.json";

/* the parsed file, or null when there is none or it is not JSON */
function layout_read(conf_dir: string): unknown
{
	try
	{
		return JSON.parse(readFileSync(`${conf_dir}/${LAYOUT_NAME}`, "utf8"));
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
function layout_write(conf_dir: string, text: string): void
{
	/* 1. the folder, then the temp file */
	const file = `${conf_dir}/${LAYOUT_NAME}`;
	const temp = `${file}.tmp`;

	mkdirSync(conf_dir, { recursive: true });
	writeFileSync(temp, text);
	/* 2. rename replaces the old file in one step */
	renameSync(temp, file);
}

function layout_get(conf_dir: string): t_reply
{
	return http_json(200, layout_read(conf_dir) ?? {});
}

async function layout_put(conf_dir: string, req: t_request): Promise<t_reply>
{
	/* 1. check the body at the edge: anything else is a 400 */
	const body = layout_parse(await req.body());

	if (!layout_is_valid(body))
		return http_json(400, { ok: false });
	/* 2. a failed write is a 500; the old file was not touched */
	try
	{
		layout_write(conf_dir, JSON.stringify(body, null, 1));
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
			handler: () => layout_get(conf_dir),
		},
		{
			method: "PUT",
			path: "/layout",
			handler: (req) => layout_put(conf_dir, req),
		},
	];
}
