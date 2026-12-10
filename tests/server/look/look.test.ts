// Tests of server/look, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import {
	mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as folder from "../../../server/look/index.ts";
import type { t_reply } from "../../../server/http/index.ts";

/* a fresh folder per test, removed when the test ends */
function conf_dir_for(t: TestContext): string
{
	const dir = mkdtempSync(join(tmpdir(), "audio-hud-look-"));

	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

/* a look over dir; what it publishes is recorded */
function start(dir: string): { sent: string[]; put: (b: string) =>
	Promise<t_reply> }
{
	/* 1. the look, recording what it sends */
	const sent: string[] = [];
	const look = folder.look_start({
		conf_dir: dir, publish: (json) => void sent.push(json),
	});
	const handler = look.routes().find((r) => r.method === "PUT")!.handler!;

	/* 2. a PUT the way the server makes one */
	return {
		sent,
		put: async (body) => handler({
			method: "PUT", path: "/look", query: new URLSearchParams(),
			headers: {}, body: async () => body,
		}),
	};
}

test("B1 A saved file is published once at start; none, or not JSON, is not",
	(t) =>
	{
		const dir = conf_dir_for(t);

		assert.deepEqual(start(dir).sent, []);
		writeFileSync(join(dir, "look.json"), "not json");
		assert.deepEqual(start(dir).sent, []);
		writeFileSync(join(dir, "look.json"),
			JSON.stringify({ "palette.app": "flame", junk: "x" }));
		assert.deepEqual(start(dir).sent, ["{\"palette.app\":\"flame\"}"]);
	});

test("B2 PUT merges the known short settings over the saved ones, saves, "
	+ "publishes and answers ok", async (t) =>
{
	/* 1. a first PUT; unknown keys, numbers and long strings are dropped */
	const dir = conf_dir_for(t);
	const look = start(dir);
	const first = await look.put(JSON.stringify({
		"palette.ghostty": "flame", tilt: "0", other: "x", gain: 6,
		smooth: "y".repeat(65),
	}));

	assert.equal(first.status, 200);
	assert.equal(first.body, "{\"ok\":true}");
	assert.deepEqual(JSON.parse(readFileSync(join(dir, "look.json"), "utf8")),
		{ "palette.ghostty": "flame", tilt: "0" });
	/* 2. a second PUT keeps the keys it does not carry */
	await look.put(JSON.stringify({ tilt: "1", "palette.even": "0" }));
	const merged = { "palette.ghostty": "flame", tilt: "1",
		"palette.even": "0" };

	assert.deepEqual(JSON.parse(readFileSync(join(dir, "look.json"), "utf8")),
		merged);
	assert.deepEqual(look.sent.map((s) => JSON.parse(s)),
		[{ "palette.ghostty": "flame", tilt: "0" }, merged]);
});

test("B3 PUT of anything but an object is a 400; nothing saved or sent",
	async (t) =>
	{
		const dir = conf_dir_for(t);
		const look = start(dir);
		const before = "{\"tilt\":\"0\"}";

		writeFileSync(join(dir, "look.json"), before);
		look.sent.length = 0;
		for (const body of ["nope", "[]", "3", "null"])
		{
			const reply = await look.put(body);

			assert.equal(reply.status, 400, body);
			assert.equal(reply.body, "{\"ok\":false}");
		}
		assert.equal(readFileSync(join(dir, "look.json"), "utf8"), before);
		assert.deepEqual(look.sent, []);
	});

test("B4 A failed write is a 500, nothing is sent, and the old file stays "
	+ "whole (temp file, then rename)", async (t) =>
{
	/* 1. a good write leaves only the file */
	const done = conf_dir_for(t);

	await start(done).put("{\"tilt\":\"0\"}");
	assert.deepEqual(readdirSync(done), ["look.json"]);
	/* 2. the temp path is blocked: the write stops before the rename */
	const cut = conf_dir_for(t);
	const old = "{\"tilt\":\"1\"}";

	writeFileSync(join(cut, "look.json"), old);
	mkdirSync(join(cut, "look.json.tmp"));
	const look = start(cut);

	look.sent.length = 0;
	const reply = await look.put("{\"tilt\":\"0\"}");

	assert.equal(reply.status, 500);
	assert.equal(reply.body, "{\"ok\":false}");
	assert.equal(readFileSync(join(cut, "look.json"), "utf8"), old);
	assert.deepEqual(look.sent, []);
});
