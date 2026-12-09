// Tests of server/assets, one per behaviour of its CONTRACT.md (PROOF-2).
// Each runs against a temp repo: the real session is never touched.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as folder from "../../../server/assets/index.ts";
import type {
	t_reply, t_request, t_route_entry,
} from "../../../server/http/index.ts";

const PAGE_HTML = "<!doctype html><title>hud</title>\n";
const MODULE_TS = "const n: number = 1;\n"
	+ "export function f(a: string): string { return a + n; }\n";
const STYLE_CSS = "body { color: #fff; }\n";
const BAD_TS = "export const = ;\n";
const ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">'
	+ '<rect width="8" height="8"/></svg>\n';

/* the temp repo and its routes, set up once before the tests */
const fx: { root: string; routes: t_route_entry[] } = { root: "", routes: [] };

function write(rel: string, text: string): void
{
	mkdirSync(dirname(join(fx.root, rel)), { recursive: true });
	writeFileSync(join(fx.root, rel), text);
}

function req(path: string): t_request
{
	return {
		method: "GET",
		path,
		query: new URLSearchParams(),
		headers: {},
		body: async () => "",
	};
}

async function ask(path: string): Promise<t_reply>
{
	/* 1. the route whose prefix covers the path; the page and the icon are
	 * exact paths */
	const prefix = path === "/" ? "/" : `/${path.split("/")[1]}/*`;
	const entry = fx.routes.find((r) => r.path === prefix || r.path === path);
	assert.ok(entry?.handler, `no route for ${path}`);
	return entry.handler(req(path));
}

function text_of(r: t_reply): string
{
	return r.body === undefined ? "" : r.body.toString();
}

before(() =>
{
	fx.root = mkdtempSync(join(tmpdir(), "assets-test-"));
	write("ui/page/index.html", PAGE_HTML);
	write("ui/x/y.ts", MODULE_TS);
	write("ui/x/style.css", STYLE_CSS);
	write("ui/x/bad.ts", BAD_TS);
	write("dsp/fft.ts", MODULE_TS);
	write("dsp/style.css", STYLE_CSS);
	write("shared/ui_context.ts", MODULE_TS);
	write("lib/util.ts", MODULE_TS);
	write("server/main.ts", MODULE_TS);
	write("data/icon.svg", ICON_SVG);
	fx.routes = folder.assets_routes(fx.root);
});

after(() =>
{
	rmSync(fx.root, { recursive: true, force: true });
});

test("B1 When / is asked, then 200, text/html; charset=utf-8, "
	+ "cache-control: no-store, the bytes of ui/page/index.html", async () =>
{
	const r = await ask("/");
	assert.equal(r.status, 200);
	assert.equal(r.headers?.["content-type"], "text/html; charset=utf-8");
	assert.equal(r.headers?.["cache-control"], "no-store");
	assert.deepEqual(r.body, Buffer.from(PAGE_HTML));
});

test("B2 When /ui/x/y.ts exists, then 200, "
	+ "text/javascript; charset=utf-8, the file with TypeScript types stripped",
async () =>
{
	const r = await ask("/ui/x/y.ts");
	assert.equal(r.status, 200);
	assert.equal(r.headers?.["content-type"], "text/javascript; charset=utf-8");
	const body = text_of(r);
	/* stripped types become spaces, so the type names are gone */
	assert.ok(!body.includes("number"), body);
	assert.ok(!body.includes("string"), body);
	assert.match(body, /export function f\(a\s*\)/);
	assert.ok(body.includes("return a + n"), body);
});

test("B3 When a .css file below ui/ is asked, "
	+ "then it is sent as text/css", async () =>
{
	const r = await ask("/ui/x/style.css");
	assert.equal(r.status, 200);
	assert.match(r.headers?.["content-type"] ?? "", /^text\/css/);
	assert.equal(text_of(r), STYLE_CSS);
});

test("B4 When the path has .., a NUL, or ends in anything but .ts or .css, "
	+ "then 404", async () =>
{
	const bad = [
		"/ui/../server/main.ts",
		"/ui/x/../../server/main.ts",
		"/ui/x/y.ts\0.txt",
		"/ui/x/y.js",
		"/ui/x/data.json",
		"/ui/x/",
		"/dsp/style.css",
	];
	for (const p of bad)
	{
		const r = await ask(p);
		assert.equal(r.status, 404, p);
	}
});

test("B5 When the folder is not ui, dsp, shared or lib (for example "
	+ "server/main.ts), then 404", async () =>
{
	/* no route covers /server, so the module handler is called directly */
	const entry = fx.routes.find((r) => r.path === "/ui/*");
	assert.ok(entry?.handler);
	const r = await entry.handler(req("/server/main.ts"));
	assert.equal(r.status, 404);
	assert.equal(text_of(r), "");
	const ok = await ask("/dsp/fft.ts");
	assert.equal(ok.status, 200);
});

test("B6 When a file is missing, then 404; when it cannot be stripped "
	+ "(syntax error), then 500; both cache-control: no-store", async () =>
{
	const missing = await ask("/ui/x/nope.ts");
	assert.equal(missing.status, 404);
	assert.equal(missing.headers?.["cache-control"], "no-store");

	const broken = await ask("/ui/x/bad.ts");
	assert.equal(broken.status, 500);
	assert.equal(broken.headers?.["cache-control"], "no-store");
});

test("B7 When /icon.svg is asked, then 200, image/svg+xml, no-store, the "
	+ "bytes of data/icon.svg; when the file is missing, then 404", async () =>
{
	const r = await ask("/icon.svg");
	assert.equal(r.status, 200);
	assert.equal(r.headers?.["content-type"], "image/svg+xml");
	assert.equal(r.headers?.["cache-control"], "no-store");
	assert.deepEqual(r.body, Buffer.from(ICON_SVG));
	const gone = folder.assets_routes(join(fx.root, "nowhere"))
		.find((e) => e.path === "/icon.svg");
	assert.equal((await gone?.handler?.(req("/icon.svg")))?.status, 404);
});
