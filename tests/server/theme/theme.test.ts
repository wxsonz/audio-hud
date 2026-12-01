// Tests of server/theme, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { theme_route, theme_watch } from "../../../server/theme/index.ts";
import type { t_reply } from "../../../server/http/index.ts";
import { golden_read } from "../../golden/golden.ts";

const SPOTIFY = "https://xpui.app.spotify.com";
const HUEWIRE = { schemes: { single: { bg: "#101010", fg: "#eeeeee" } } };
const GCS = {
	schemes: { dark: { bg: "#202020" }, light: { bg: "#fafafa" } },
};

type t_golden_reply =
{
	status: number;
	headers: Record<string, string>;
	body: string;
};

/* a temp cache dir and the app theme file the golden was made with */
function make_rig(): { cache: string; app_file: string; root: string }
{
	const root = mkdtempSync(join(tmpdir(), "theme-test-"));
	const golden = golden_read("server_theme") as
		Record<string, t_golden_reply>;
	const app = (JSON.parse(golden.none.body) as { app: unknown }).app;
	const app_file = `${root}/theme.json`;

	writeFileSync(app_file, JSON.stringify(app));
	return { cache: `${root}/cache`, app_file, root };
}

function put_scheme(cache: string, dir: string, value: unknown): void
{
	mkdirSync(`${cache}/${dir}`, { recursive: true });
	writeFileSync(`${cache}/${dir}/scheme.json`, JSON.stringify(value));
}

async function ask(
	cache: string, app_file: string, origin?: string): Promise<t_reply>
{
	const route = theme_route({ cache_dir: cache, app_theme_file: app_file });
	const headers = origin ? { origin } : {};

	assert.equal(route.method, "GET");
	assert.equal(route.path, "/theme");
	return route.handler!({
		method: "GET",
		path: "/theme",
		query: new URLSearchParams(),
		headers,
		body: async () => "",
	});
}

function sleep(ms: number): Promise<void>
{
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function count_resources(name: string): number
{
	return process.getActiveResourcesInfo().filter((n) => n === name).length;
}

test("B1 When huewire/scheme.json exists under the cache dir, then ghostty is its JSON; else the ghostty_colour_sync one; else null", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const rig = make_rig();
	const golden = golden_read("server_theme") as
		Record<string, t_golden_reply>;
	const as_golden = (r: t_reply): t_golden_reply => (
		{ status: r.status, headers: r.headers!, body: String(r.body) });

	try
	{
		assert.deepEqual(
			as_golden(await ask(rig.cache, rig.app_file)), golden.none);
		put_scheme(rig.cache, "ghostty_colour_sync", GCS);
		assert.deepEqual(
			as_golden(await ask(rig.cache, rig.app_file)), golden.gcs_only);
		put_scheme(rig.cache, "huewire", HUEWIRE);
		assert.deepEqual(
			as_golden(await ask(rig.cache, rig.app_file)),
			golden.huewire_wins);
		/* a bad scheme file is null, then the fallback answers */
		writeFileSync(`${rig.cache}/huewire/scheme.json`, "{not json");
		const body = JSON.parse(
			String((await ask(rig.cache, rig.app_file)).body));

		assert.deepEqual(body.ghostty, GCS);
	}
	finally
	{
		rmSync(rig.root, { recursive: true, force: true });
	}
});

test("B2 app is the JSON of the file app_theme_file names, or {} when unreadable", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const rig = make_rig();

	try
	{
		const good = JSON.parse(
			String((await ask(rig.cache, rig.app_file)).body));

		assert.equal(good.app.theme_name, "audio-hud");
		const missing = JSON.parse(
			String((await ask(rig.cache, `${rig.root}/nope.json`)).body));

		assert.deepEqual(missing.app, {});
		writeFileSync(rig.app_file, "oops");
		const bad = JSON.parse(
			String((await ask(rig.cache, rig.app_file)).body));

		assert.deepEqual(bad.app, {});
	}
	finally
	{
		rmSync(rig.root, { recursive: true, force: true });
	}
});

test("B3 When the Origin is the Spotify page, then the answer carries access-control-allow-origin and vary: origin; for any other origin, neither", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const rig = make_rig();

	try
	{
		const spotify = await ask(rig.cache, rig.app_file, SPOTIFY);

		assert.equal(spotify.headers!["access-control-allow-origin"], SPOTIFY);
		assert.equal(spotify.headers!.vary, "origin");
		for (const origin of ["https://example.test", undefined])
		{
			const other = await ask(rig.cache, rig.app_file, origin);

			assert.equal(other.headers!["access-control-allow-origin"],
				undefined);
			assert.equal(other.headers!.vary, undefined);
		}
	}
	finally
	{
		rmSync(rig.root, { recursive: true, force: true });
	}
});

test("B4 When a scheme file is rewritten (in place or by rename), then on_change is called once within 300 ms", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const rig = make_rig();
	let calls = 0;

	put_scheme(rig.cache, "huewire", HUEWIRE);
	const stop = theme_watch(rig.cache, () => { calls += 1; });

	try
	{
		/* in place */
		writeFileSync(`${rig.cache}/huewire/scheme.json`, "{}");
		await sleep(300);
		assert.equal(calls, 1);
		/* by rename */
		writeFileSync(`${rig.cache}/huewire/scheme.tmp`, "{\"a\":1}");
		renameSync(`${rig.cache}/huewire/scheme.tmp`,
			`${rig.cache}/huewire/scheme.json`);
		await sleep(300);
		assert.equal(calls, 2);
	}
	finally
	{
		stop();
		rmSync(rig.root, { recursive: true, force: true });
	}
});

test("B5 When neither scheme directory exists, then theme_watch watches nothing, costs nothing, and the stop function is a no-op", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const rig = make_rig();

	await sleep(100);
	const before = count_resources("FSEventWrap");
	let calls = 0;
	const stop = theme_watch(rig.cache, () => { calls += 1; });

	try
	{
		assert.equal(count_resources("FSEventWrap"), before);
		assert.doesNotThrow(() => stop());
		assert.doesNotThrow(() => stop());
		assert.equal(calls, 0);
	}
	finally
	{
		rmSync(rig.root, { recursive: true, force: true });
	}
});

test("B6 When nothing changes, then no timer runs (idle costs zero)", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const rig = make_rig();

	put_scheme(rig.cache, "huewire", HUEWIRE);
	/* let the handles closed by earlier tests go away */
	await sleep(100);
	const timers = count_resources("Timeout");
	const watchers = count_resources("FSEventWrap");
	let calls = 0;
	const stop = theme_watch(rig.cache, () => { calls += 1; });

	try
	{
		assert.equal(count_resources("FSEventWrap"), watchers + 1);
		await sleep(250);
		assert.equal(count_resources("Timeout"), timers);
		assert.equal(calls, 0);
		/* a stopped watch leaves nothing behind, even mid-debounce */
		writeFileSync(`${rig.cache}/huewire/scheme.json`, "{}");
		await sleep(30);
		stop();
		await sleep(200);
		assert.equal(calls, 0);
		assert.equal(count_resources("FSEventWrap"), watchers);
	}
	finally
	{
		stop();
		rmSync(rig.root, { recursive: true, force: true });
	}
});
