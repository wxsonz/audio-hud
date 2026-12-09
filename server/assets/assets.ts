// The page and the browser modules: an allow-list of files, TypeScript types
// stripped on the way out. Anything not on the list is a 404 (CONTRACT B4-B6).
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";

type t_asset_kind = "page" | "script" | "style" | "icon";

const ASSET_TYPES: Record<t_asset_kind, string> = {
	page: "text/html; charset=utf-8",
	script: "text/javascript; charset=utf-8",
	style: "text/css; charset=utf-8",
	icon: "image/svg+xml",
};

const PAGE_PATH = "ui/page/index.html";
const ICON_PATH = "data/icon.svg";
const SCRIPT_FOLDERS: ReadonlySet<string> =
	new Set(["ui", "dsp", "shared", "lib"]);
const STYLE_FOLDERS: ReadonlySet<string> = new Set(["ui"]);
const MODULE_PREFIXES = ["/ui/*", "/dsp/*", "/shared/*", "/lib/*"];

export function assets_routes(repo_dir: string): t_route_entry[]
{
	/* 1. the page at / */
	const page: t_route_entry = {
		method: "GET",
		path: "/",
		handler: () => assets_page(repo_dir),
	};

	/* 2. every module and style under the four folders, one handler */
	const modules = MODULE_PREFIXES.map((path): t_route_entry => ({
		method: "GET",
		path,
		handler: (req) => assets_module(repo_dir, req),
	}));
	/* 3. the app icon, the page's favicon: data/icon.svg as it is */
	const icon: t_route_entry = {
		method: "GET",
		path: "/icon.svg",
		handler: () => assets_serve(join(repo_dir, ICON_PATH), "icon"),
	};

	return [page, ...modules, icon];
}

function assets_page(repo_dir: string): t_reply
{
	return assets_serve(join(repo_dir, PAGE_PATH), "page");
}

function assets_module(repo_dir: string, req: t_request): t_reply
{
	/* 1. only what the allow-list names; everything else is 404 */
	const kind = assets_kind(req.path);
	if (kind === null)
		return assets_empty(404);

	/* 2. the file, below the repo root */
	return assets_serve(join(repo_dir, req.path), kind);
}

/* the kind of file a path may serve, or null: the allow-list */
function assets_kind(path: string): t_asset_kind | null
{
	/* 1. no way up and no NUL byte */
	if (path.includes("..") || path.includes("\0"))
		return null;

	/* 2. the first folder decides; .css only below ui/ */
	const [folder = ""] = path.slice(1).split("/");
	if (path.endsWith(".ts") && SCRIPT_FOLDERS.has(folder))
		return "script";
	if (path.endsWith(".css") && STYLE_FOLDERS.has(folder))
		return "style";
	return null;
}

function assets_serve(file: string, kind: t_asset_kind): t_reply
{
	/* 1. read the file; a missing one is 404, another read error 500 */
	let body: Buffer;
	try
	{
		body = readFileSync(file);
	}
	catch (e)
	{
		return assets_failed(e);
	}

	/* 2. the page, styles and the icon go out as they are */
	if (kind !== "script")
		return assets_ok(kind, body);

	/* 3. browser TypeScript: types stripped; no parse is a 500 */
	return assets_script(body);
}

function assets_script(src: Buffer): t_reply
{
	try
	{
		return assets_ok("script", stripTypeScriptTypes(src.toString("utf8")));
	}
	catch
	{
		return assets_empty(500);
	}
}

function assets_ok(kind: t_asset_kind, body: string | Buffer): t_reply
{
	return {
		status: 200,
		headers: {
			"content-type": ASSET_TYPES[kind],
			"cache-control": "no-store",
		},
		body,
	};
}

function assets_empty(status: number): t_reply
{
	return { status, headers: { "cache-control": "no-store" }, body: "" };
}

function assets_failed(e: unknown): t_reply
{
	return assets_empty(assets_is_missing(e) ? 404 : 500);
}

function assets_is_missing(e: unknown): boolean
{
	if (typeof e !== "object" || e === null || !("code" in e))
		return false;
	return e.code === "ENOENT" || e.code === "ENOTDIR";
}
