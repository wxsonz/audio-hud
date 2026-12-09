// Test of server/main.ts: the routes it registers are exactly ROUTES of
// shared/http_routes.ts (a route in one and not the other fails).
// The real entry is started on Linux against the fake programs of the
// golden harness, and every method and path is asked once.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { ROUTES } from "../../../shared/index.ts";
import { base_scenario } from "../../golden/server_fixtures.ts";
import { start_rig, stop_rig } from "../../golden/server_harness.ts";
import type { t_rig } from "../../golden/server_harness.ts";
import { SERVER_ENTRY } from "../../golden/subject_server.ts";

const METHODS = ["GET", "POST", "PUT"];
/* a real file under each module folder, so a 404 can only mean no route */
const WILDCARDS: Record<string, string> = {
	"/ui/*": "/ui/page/page.ts",
	"/dsp/*": "/dsp/fft/index.ts",
	"/shared/*": "/shared/index.ts",
	"/lib/*": "/lib/index.ts",
};
/* paths that must stay unrouted: the old script routes, a made-up path */
const NEVER = ["/hud.js", "/dsp.js", "/worker.js", "/nope"];

/* the running server; set once by `before` */
const held: { rig: t_rig | null } = { rig: null };

/* the status of the answer's head; the body (a stream) is not waited for */
async function status_of(method: string, path: string): Promise<number>
{
	/* 1. one request; the answer's head is enough */
	const port = held.rig?.port ?? 0;

	return new Promise((resolve, reject) =>
	{
		const req = request({
			host: "127.0.0.1",
			port,
			method,
			path,
			headers: { host: `127.0.0.1:${port}` },
		}, (res) =>
		{
			resolve(res.statusCode ?? 0);
			req.destroy();
		});

		req.on("error", () => undefined);
		setTimeout(() => reject(new Error(`no answer: ${method} ${path}`)),
			5000).unref();
		req.end();
	});
}

before(async () =>
{
	held.rig = await start_rig(base_scenario());
});
after(() =>
{
	if (held.rig)
		stop_rig(held.rig);
});

test("main registers exactly the routes of ROUTES (win only on Windows)",
	{ skip: process.platform === "win32" }, async () =>
{
	/* 1. what ROUTES promises on Linux: everything but the win routes */
	const want = new Set<string>();

	for (const r of ROUTES)
	{
		if (r.owner !== "server/win")
			want.add(`${r.method} ${r.path}`);
	}
	/* 2. ask every method of every listed path, and the never paths */
	const paths = new Set<string>(NEVER);

	for (const r of ROUTES)
		paths.add(r.path);
	const got = new Set<string>();

	for (const path of paths)
	{
		for (const method of METHODS)
		{
			const real = WILDCARDS[path] ?? path;
			const status = await status_of(method, real);

			if (status !== 404)
				got.add(`${method} ${path}`);
		}
	}
	/* 3. the two sets are the same */
	assert.deepEqual([...got].sort(), [...want].sort());
});

test("main answers 404 on Linux for the win routes and POST /",
	{ skip: process.platform === "win32" }, async () =>
{
	assert.equal(await status_of("GET", "/win"), 404);
	assert.equal(await status_of("POST", "/win?cmd=min"), 404);
	assert.equal(await status_of("POST", "/"), 404);
});

test("main exits 1 when its port is taken, instead of running without a "
	+ "listener", { skip: process.platform === "win32" }, async () =>
{
	/* 1. a second server on the first one's port, same fakes and HOME */
	const rig = held.rig!;
	const proc = spawn(process.execPath, ["--no-warnings", SERVER_ENTRY], {
		env: {
			PATH: `${rig.root}/bin`,
			HOME: `${rig.root}/home`,
			XDG_CONFIG_HOME: `${rig.root}/config`,
			XDG_DATA_HOME: `${rig.root}/data`,
			XDG_CACHE_HOME: `${rig.root}/cache`,
			FAKE_DIR: rig.fake_dir,
			PORT: String(rig.port),
			AUDIO_HUD_NO_UPDATE_CHECK: "1",
		},
		stdio: "ignore",
	});
	/* 2. it exits on its own, with 1 */
	const code = await new Promise<number | null>((resolve) =>
	{
		const timer = setTimeout(() =>
		{
			proc.kill("SIGKILL");
			resolve(null);
		}, 8000);

		proc.on("exit", (c) =>
		{
			clearTimeout(timer);
			resolve(c);
		});
	});

	assert.equal(code, 1);
});
