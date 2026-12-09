// Tests of server/update, one per behaviour of its CONTRACT.md (PROOF-2).
// The network, the clock and the store are fakes: no test reaches GitHub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as update from "../../../server/update/index.ts";
import {
	UPDATE_EVERY_MS, UPDATE_PAGE, update_due, update_newer, update_setting_of,
	update_tag_of, update_version,
} from "../../../server/update/update.ts";
import type { t_update_deps } from "../../../server/update/index.ts";
import type { t_request } from "../../../server/http/index.ts";

const DAY = UPDATE_EVERY_MS;
const NOW = 1_800_000_000_000;

type t_fake = {
	deps: t_update_deps;
	fetches: number;
	saved: number[];
	published: string[];
	set_tag: (tag: string | null) => void;
};

/* a world with a fixed clock, an empty store and a release tag of 1.2.0 */
function fake(over: Partial<t_update_deps> = {}, last: number | null = null)
	: t_fake
{
	/* 1. what the fakes record, then the deps that write to it */
	const f = {
		fetches: 0,
		saved: [] as number[],
		published: [] as string[],
		tag: "v1.2.0" as string | null,
	};
	const deps: t_update_deps = {
		enabled: true,
		current: "0.1.0",
		store: { last_ms: () => last, save: (ms) => f.saved.push(ms) },
		fetch_tag: async () =>
		{
			f.fetches++;
			return f.tag;
		},
		now_ms: () => NOW,
		publish: (text) => f.published.push(text),
		...over,
	};

	/* 2. the handle the tests read and set */
	return {
		deps,
		get fetches() { return f.fetches; },
		saved: f.saved,
		published: f.published,
		set_tag: (tag) => { f.tag = tag; },
	};
}

function post(body: string): t_request
{
	return {
		method: "POST", path: "/update",
		query: new URLSearchParams(), headers: {},
		body: async () => body,
	};
}

test("B1 When no check was tried or the last one is a day old, then it is "
	+ "due; within the day, not", () =>
{
	assert.equal(update_due(null, NOW), true);
	assert.equal(update_due(NOW - DAY, NOW), true);
	assert.equal(update_due(NOW - DAY + 1, NOW), false);
});

test("B2 When the tag is v1.2.0 or 1.2.0, then the version is 1.2.0; "
	+ "anything else is null", () =>
{
	assert.equal(update_version("v1.2.0"), "1.2.0");
	assert.equal(update_version("1.2.0"), "1.2.0");
	assert.equal(update_version("latest"), null);
	assert.equal(update_version("v1.2"), null);
});

test("B3 When versions are compared, then numbers count, not text: 1.10.0 is "
	+ "newer than 1.9.0; equal or older is not newer", () =>
{
	assert.equal(update_newer("1.10.0", "1.9.0"), true);
	assert.equal(update_newer("1.2.0", "1.2.0"), false);
	assert.equal(update_newer("1.1.9", "1.2.0"), false);
});

test("B4 When a page connects and a check is due, then the release is "
	+ "fetched once, the time is saved, and a newer tag is published",
async () =>
{
	const f = fake();
	const u = update.update_start(f.deps);

	await u.check();
	assert.equal(f.fetches, 1);
	assert.deepEqual(f.saved, [NOW]);
	assert.deepEqual(f.published.map((t) => JSON.parse(t)),
		[{ version: "1.2.0", url: UPDATE_PAGE }]);
});

test("B5 When a check is not due, then nothing is fetched", async () =>
{
	const f = fake({}, NOW - 1000);
	const u = update.update_start(f.deps);

	await u.check();
	assert.equal(f.fetches, 0);
	assert.deepEqual(f.saved, []);
});

test("B6 When the setting is off, then nothing is fetched; the page cannot "
	+ "turn on a check that the env turned off", async () =>
{
	const f = fake({ enabled: false });
	const u = update.update_start(f.deps);

	await u.check();
	const r = await u.route().handler!(post('{"check":true}'));
	assert.equal(r.status, 200);
	await new Promise((res) => setTimeout(res, 0));
	assert.equal(f.fetches, 0);
	const g = fake({ enabled: true });
	const v = update.update_start(g.deps);

	await v.route().handler!(post('{"check":false}'));
	await v.check();
	assert.equal(g.fetches, 0);
});

test("B7 When the fetch fails or the tag is not x.y.z, then nothing is "
	+ "published, and the attempt is still saved", async () =>
{
	const f = fake();
	const u = update.update_start(f.deps);

	f.set_tag(null);
	await u.check();
	f.set_tag("nightly");
	await u.check();
	assert.deepEqual(f.published, []);
	assert.deepEqual(f.saved, [NOW], "saved once: the second is not due");
});

test("B8 When the release is the same as or older than this build, then "
	+ "nothing is published", async () =>
{
	const same = fake({ current: "1.2.0" });
	await update.update_start(same.deps).check();
	const old = fake({ current: "2.0.0" });
	await update.update_start(old.deps).check();
	assert.deepEqual(same.published, []);
	assert.deepEqual(old.published, []);
});

test("B9 POST /update with {check: false} answers 200 and stops the checks; "
	+ "{check: true} turns them on again; any other body is 400", async () =>
{
	const f = fake();
	const u = update.update_start(f.deps);
	const route = u.route();

	assert.equal(route.method, "POST");
	assert.equal(route.path, "/update");
	const off = await route.handler!(post('{"check":false}'));
	assert.deepEqual([off.status, off.body], [200, '{"ok":true}']);
	await u.check();
	assert.equal(f.fetches, 0);
	const on = await route.handler!(post('{"check":true}'));
	assert.equal(on.status, 200);
	await new Promise((r) => setTimeout(r, 0));
	assert.equal(f.fetches, 1);
	const bad = await route.handler!(post('{"check":"yes"}'));
	assert.equal(bad.status, 400);
	assert.equal(update_setting_of("not json"), null);
});

test("B10 update_file_store keeps the attempt time across restarts; a "
	+ "missing or broken file reads as no attempt", () =>
{
	const dir = mkdtempSync(join(tmpdir(), "update-test-"));
	try
	{
		const data = join(dir, "audio-hud");
		const store = update.update_file_store(data);

		assert.equal(store.last_ms(), null);
		store.save(NOW);
		assert.equal(update.update_file_store(data).last_ms(), NOW);
		writeFileSync(join(data, "update.json"), "{broken");
		assert.equal(update.update_file_store(data).last_ms(), null);
		assert.equal(update_tag_of('{"tag_name":"v1.2.0"}'), "v1.2.0");
		assert.equal(update_tag_of("[]"), null);
		const kept = readFileSync(join(data, "update.json"), "utf8");

		assert.equal(kept, "{broken");
	}
	finally
	{
		rmSync(dir, { recursive: true, force: true });
	}
});
