// Tests of server/layout, one per behaviour of its CONTRACT.md (PROOF-2).
// The answers are compared with what the old server recorded (golden).
import { test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import {
	mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as folder from "../../../server/layout/index.ts";
import type { t_reply, t_request } from "../../../server/http/index.ts";
import { golden_read } from "../../golden/golden.ts";

const GOOD = {
	cur: 1,
	layouts: [{ name: "mix", slots: [{ id: "spec", w: 1 }] }],
	sources: { mode: "all", apps: [] },
};

/* a fresh folder per test, removed when the test ends */
function conf_dir_for(t: TestContext): string
{
	const dir = mkdtempSync(join(tmpdir(), "audio-hud-layout-"));

	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

/* the parts of a reply that the golden records */
function shape(reply: t_reply): unknown
{
	return { status: reply.status, headers: reply.headers, body: reply.body };
}

function golden_of(name: string): unknown
{
	const all = golden_read("server_layout") as Record<string, unknown>;

	return all[name];
}

function request(method: string, body: string, place?: string): t_request
{
	return {
		method,
		path: "/layout",
		query: new URLSearchParams(place ? { place } : {}),
		headers: {},
		body: async () => body,
	};
}

/* calls the GET or PUT handler of layout_routes the way the server does */
async function call(
	conf_dir: string, method: "GET" | "PUT", body = "",
	place?: string): Promise<t_reply>
{
	const entry = folder.layout_routes(conf_dir)
		.find((r) => r.method === method);
	const handler = entry?.handler;

	if (!handler)
		throw new Error(`no ${method} /layout handler`);
	return handler(request(method, body, place));
}

test("B1 When no file exists or it is not JSON, then GET answers {}",
	async (t) =>
	{
		const dir = conf_dir_for(t);

		assert.deepEqual(shape(await call(dir, "GET")), golden_of("get_empty"));
		writeFileSync(join(dir, "layout.json"), "not json");
		assert.deepEqual(shape(await call(dir, "GET")), golden_of("get_empty"));
	});

test("B2 When PUT carries JSON with a layouts array, then the file holds "
	+ "the body as JSON.stringify(body, null, 1) and the answer is ok",
	async (t) =>
	{
		const dir = conf_dir_for(t);
		const reply = await call(dir, "PUT", JSON.stringify(GOOD));

		assert.deepEqual(shape(reply), golden_of("put_good"));
		assert.equal(readFileSync(join(dir, "layout.json"), "utf8"),
			golden_of("file_text"));
		assert.deepEqual(shape(await call(dir, "GET")), golden_of("get_after"));
	});

test("B3 When PUT carries anything else, then 400 {ok:false} and the file "
	+ "is untouched", async (t) =>
	{
		const dir = conf_dir_for(t);
		const before = "{\"cur\":0,\"layouts\":[]}";
		const cases: [string, string][] = [
			["put_not_json", "nope"],
			["put_no_layouts", JSON.stringify({ cur: 0 })],
			["put_layouts_not_array", JSON.stringify({ layouts: "x" })],
		];

		writeFileSync(join(dir, "layout.json"), before);
		for (const [name, body] of cases)
		{
			const reply = await call(dir, "PUT", body);

			assert.deepEqual(shape(reply), golden_of(name));
		}
		assert.equal(readFileSync(join(dir, "layout.json"), "utf8"), before);
	});

test("B4 When the write fails, then 500 {ok:false}", async (t) =>
{
	/* a plain file where the config folder should be: it cannot be made */
	const dir = conf_dir_for(t);
	const blocked = join(dir, "blocked");

	writeFileSync(blocked, "a file, not a folder");
	const reply = await call(blocked, "PUT", JSON.stringify({ layouts: [] }));

	assert.equal(reply.status, 500);
	assert.equal(reply.body, "{\"ok\":false}");
});

test("B5 When a write is interrupted, then the old file is intact: the new "
	+ "bytes go to a temp file in the same folder, then rename", async (t) =>
{
	/* 1. a good write leaves only the file: the temp file was renamed away */
	const done = conf_dir_for(t);

	await call(done, "PUT", JSON.stringify(GOOD));
	assert.deepEqual(readdirSync(done), ["layout.json"]);

	/* 2. the temp path is blocked, so the write stops before the rename */
	const cut = conf_dir_for(t);
	const old = "{\"cur\":0,\"layouts\":[]}";

	writeFileSync(join(cut, "layout.json"), old);
	mkdirSync(join(cut, "layout.json.tmp"));
	const reply = await call(cut, "PUT", JSON.stringify(GOOD));

	assert.equal(reply.status, 500);
	assert.equal(readFileSync(join(cut, "layout.json"), "utf8"), old);
});

test("B6 Another place has its own file; a bad place name is a 400",
	async (t) =>
	{
		/* 1. desk2 is written and read on its own; main is untouched */
		const dir = conf_dir_for(t);
		const main = "{\"cur\":0,\"layouts\":[]}";

		writeFileSync(join(dir, "layout.json"), main);
		await call(dir, "PUT", JSON.stringify(GOOD), "desk2");
		assert.deepEqual(
			JSON.parse(readFileSync(join(dir, "layout.desk2.json"), "utf8")),
			GOOD);
		const body = async (place: string): Promise<unknown> =>
			JSON.parse(String((await call(dir, "GET", "", place)).body));

		assert.deepEqual(await body("desk2"), GOOD);
		assert.equal(readFileSync(join(dir, "layout.json"), "utf8"), main);
		assert.deepEqual(await body("new"), {});
		/* 2. a name that is not a place name: 400, nothing written */
		for (const place of ["../x", "A", "a b"])
		{
			assert.equal((await call(dir, "GET", "", place)).status, 400);
			assert.equal(
				(await call(dir, "PUT", JSON.stringify(GOOD), place)).status,
				400);
		}
		assert.deepEqual(readdirSync(dir).sort(),
			["layout.desk2.json", "layout.json"]);
	});

