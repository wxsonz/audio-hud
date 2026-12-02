// Tests of server/capture, one per behaviour of its CONTRACT.md (PROOF-2).
// The programs are the shims of tests/golden (make_shims): nothing real runs.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { exec_create } from "../../../server/exec/index.ts";
import type { t_exec } from "../../../server/exec/index.ts";
import type { t_route_entry } from "../../../server/http/index.ts";
import {
	capture_pw_record_args, capture_route,
} from "../../../server/capture/index.ts";
import { golden_read } from "../../golden/golden.ts";
import { base_scenario } from "../../golden/server_fixtures.ts";
import {
	make_shims, sleep_ms, wait_until,
} from "../../golden/server_harness.ts";

type t_call = { cmd: string; args: string[] };
type t_rig =
{
	root: string;
	fake_dir: string;
	bin: string;
	children: ChildProcess[];
};
type t_served = { base: string; server: Server };

/* the golden answers of the old code: the argument lists and the links */
function golden_args(tap: string): string[]
{
	const all = golden_read("server_pcm_taps") as
		Record<string, { pw_record_args: string[] }>;

	return all[tap].pw_record_args;
}

function golden_apps(variant: string):
	{ pw_record_args: string[]; links: string[][] }
{
	const all = golden_read("server_pcm_apps") as
		Record<string, { pw_record_args: string[]; links: string[][] }>;

	return all[variant];
}

/* a temp root with the shims for every program, and a scenario */
function rig_make(scenario: Record<string, unknown>): t_rig
{
	const root = mkdtempSync(`${tmpdir()}/audio-hud-capture-`);
	const { fake_dir, bin } = make_shims(root, scenario);

	return { root, fake_dir, bin, children: [] };
}

function rig_scenario(rig: t_rig, scenario: Record<string, unknown>): void
{
	writeFileSync(`${rig.fake_dir}/scenario.json`, JSON.stringify(scenario));
}

/* exec on the shims; every child is kept so a test can watch it. With
 * fail_spawn, spawn throws as a program that cannot start does */
function rig_exec(rig: t_rig, fail_spawn = false): t_exec
{
	/* 1. the real exec, on the shims' PATH */
	const real = exec_create({ PATH: rig.bin, FAKE_DIR: rig.fake_dir });

	/* 2. spawn is recorded, or it throws */
	return {
		run: real.run,
		spawn: (cmd, args) =>
		{
			if (fail_spawn)
				throw new Error(`cannot start ${cmd}`);
			const child = real.spawn(cmd, args);

			rig.children.push(child);
			return child;
		},
	};
}

/* every call the shims logged, in order; none before the first call */
function rig_calls(rig: t_rig, cmd?: string): t_call[]
{
	/* 1. the log, empty before the first call */
	let text = "";

	try
	{
		text = readFileSync(`${rig.fake_dir}/calls.log`, "utf8");
	}
	catch
	{
		/* no program has run yet */
	}
	/* 2. one call per line, optionally only one program's */
	const all = text.split("\n").filter(Boolean)
		.map((l) => JSON.parse(l) as t_call);

	return cmd ? all.filter((c) => c.cmd === cmd) : all;
}

function rig_last_args(rig: t_rig): string[]
{
	return rig_calls(rig, "pw-record").at(-1)?.args ?? [];
}

function rig_stop(rig: t_rig): void
{
	for (const child of rig.children)
		child.kill();
	rmSync(rig.root, { recursive: true, force: true });
}

/* the capture route of a rig, on a loopback port */
function serve_rig(rig: t_rig, quantum: number): Promise<t_served>
{
	return serve(capture_route({
		exec: rig_exec(rig), quantum: async () => quantum,
	}));
}

/* the route's stream on a loopback port, as the server runs it */
async function serve(route: t_route_entry): Promise<t_served>
{
	const server = createServer((req, res) =>
	{
		const url = new URL(req.url ?? "/", "http://127.0.0.1");

		void route.stream?.(req, res, url);
	});

	await new Promise<void>((resolve) =>
	{
		server.listen(0, "127.0.0.1", resolve);
	});
	const addr = server.address();
	const port = typeof addr === "object" && addr ? addr.port : 0;

	return { base: `http://127.0.0.1:${port}`, server };
}

function unserve(srv: t_served): void
{
	srv.server.close();
	srv.server.closeAllConnections();
}

async function get(base: string, path: string)
{
	const r = await fetch(base + path);
	const body = Buffer.from(await r.arrayBuffer());

	return { status: r.status, headers: r.headers, body };
}

/* the value after a flag in an argument list, if the flag is there */
function value_after(args: string[], flag: string): string | undefined
{
	const at = args.indexOf(flag);

	return at < 0 ? undefined : args[at + 1];
}

/* the node.name of the -P properties of a pw-record call */
function node_of(args: string[]): string | undefined
{
	const props = value_after(args, "-P") ?? "";

	return /node\.name=(\S+)/.exec(props)?.[1];
}

test("B1 When tap=track, then the target is easyeffects_sink if it "
	+ "exists, else the default sink; the node is audio-hud-track",
	async () =>
{
	/* 1. with the Easy Effects sink in the graph */
	const sc = base_scenario();
	const rig = rig_make(sc);
	const srv = await serve_rig(rig, 256);

	try
	{
		await get(srv.base, "/pcm?tap=track");
		assert.deepEqual(rig_last_args(rig), golden_args("track"));
		/* 2. without it: the default sink is the target, same node */
		const sinks = (sc.sinks as { name: string }[])
			.filter((s) => s.name !== "easyeffects_sink");

		rig_scenario(rig, { ...sc, sinks });
		await get(srv.base, "/pcm?tap=track");
		const args = rig_last_args(rig);

		assert.equal(value_after(args, "--target"), "alsa_output.test");
		assert.equal(node_of(args), "audio-hud-track");
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B2 When tap=heard, then there is no --target, so it follows "
	+ "the default sink, and the node is audio-hud-heard", async () =>
{
	const rig = rig_make(base_scenario());
	const srv = await serve_rig(rig, 256);

	try
	{
		const r = await get(srv.base, "/pcm?tap=heard");
		const args = rig_last_args(rig);

		assert.deepEqual(args, golden_args("heard"));
		assert.equal(args.includes("--target"), false);
		assert.equal(node_of(args), "audio-hud-heard");
		assert.equal(r.headers.get("x-sink"), "alsa_output.test");
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B3 When tap is another name, then that sink is the target and "
	+ "the node is audio-hud-custom", async () =>
{
	const rig = rig_make(base_scenario());
	const srv = await serve_rig(rig, 256);

	try
	{
		const r = await get(srv.base, "/pcm?tap=alsa_output.test");
		const args = rig_last_args(rig);

		assert.deepEqual(args, golden_args("alsa_output.test"));
		assert.equal(value_after(args, "--target"), "alsa_output.test");
		assert.equal(node_of(args), "audio-hud-custom");
		assert.equal(r.headers.get("x-sink-desc"), "Test Speakers");
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B4 --latency is the graph's default quantum read when the capture "
	+ "starts, and nothing here sets a quantum", async () =>
{
	/* 1. each capture asks for the quantum the graph has then */
	const rig = rig_make(base_scenario());
	const now = { quantum: 512 };
	const srv = await serve(capture_route({
		exec: rig_exec(rig), quantum: async () => now.quantum,
	}));

	try
	{
		await get(srv.base, "/pcm?tap=track");
		assert.equal(value_after(rig_last_args(rig), "--latency"), "512");
		now.quantum = 1024;
		await get(srv.base, "/pcm?tap=apps&only=spotify");
		assert.equal(value_after(rig_last_args(rig), "--latency"), "1024");
		/* 2. no program that sets the graph is ever started */
		const cmds = new Set(rig_calls(rig).map((c) => c.cmd));

		assert.equal(cmds.has("pw-metadata"), false);
		assert.equal(cmds.has("pw-cli"), false);
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
	/* 3. the pure argument list matches the pinned one at 256 */
	assert.deepEqual(
		capture_pw_record_args("audio-hud-track", "easyeffects_sink", 256),
		golden_args("track"));
});

test("B5 The answer carries x-tap, x-sink, x-sink-desc (description "
	+ "URI-encoded, %20 as a space) and the stream bytes unchanged", async () =>
{
	const sc = base_scenario();
	const rig = rig_make(sc);
	const srv = await serve_rig(rig, 256);

	try
	{
		const r = await get(srv.base, "/pcm?tap=track");

		assert.equal(r.status, 200);
		assert.equal(r.headers.get("content-type"), "application/octet-stream");
		assert.equal(r.headers.get("cache-control"), "no-store");
		assert.equal(r.headers.get("x-tap"), "track");
		assert.equal(r.headers.get("x-sink"), "easyeffects_sink");
		assert.equal(r.headers.get("x-sink-desc"), "Easy Effects Sink");
		assert.deepEqual(r.body, Buffer.from(sc.pcm_bytes as number[]));
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B6 When the client goes away or pw-record exits, then the "
	+ "other one is stopped", async () =>
{
	/* 1. pw-record exits: the answer ends with the bytes it wrote */
	const rig = rig_make(base_scenario());
	const srv = await serve_rig(rig, 256);

	try
	{
		const r = await get(srv.base, "/pcm?tap=track");

		/* the pipe can end the answer before the exit event: wait for it */
		const child = rig.children[0];

		assert.equal(r.body.length, 16);
		assert.ok(child, "pw-record was started");
		await wait_until(() => child.exitCode !== null, "pw-record to exit");
		assert.equal(child.exitCode, 0);
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
	/* 2. the client goes away: pw-record is killed */
	const slow = rig_make({ ...base_scenario(), record_keep_ms: 10000 });
	const srv2 = await serve_rig(slow, 256);

	try
	{
		const ac = new AbortController();
		const url = `${srv2.base}/pcm?tap=track`;
		const r = await fetch(url, { signal: ac.signal });

		assert.equal(r.status, 200);
		ac.abort();
		const child = slow.children[0];

		assert.ok(child, "pw-record was started");
		await wait_until(() => child.exitCode !== null
			|| child.signalCode !== null, "pw-record to stop");
		assert.equal(child.signalCode, "SIGTERM");
	}
	finally
	{
		unserve(srv2);
		rig_stop(slow);
	}
});

test("B7 When tap=apps, then the capture node is audio-hud-apps-<n> "
	+ "with autoconnect off, the chosen apps are linked in and stale "
	+ "links removed every 2 s; the links stop with the capture",
	async () =>
{
	/* 1. one stale link into the capture node, to be removed */
	const base = base_scenario();
	const stale = {
		id: 40, type: "PipeWire:Interface:Link",
		info: {
			"input-node-id": 10, "output-port-id": 99, "input-port-id": 11,
		},
	};
	const sc = {
		...base, record_keep_ms: 1500,
		pw_dump: [...(base.pw_dump as unknown[]), stale],
	};
	const rig = rig_make(sc);
	const srv = await serve_rig(rig, 256);

	try
	{
		/* 2. the answer ends when pw-record does, after its first links */
		const r = await get(srv.base, "/pcm?tap=apps&only=spotify");
		const want = golden_apps("only=spotify");
		const links = rig_calls(rig, "pw-link").map((c) => c.args);

		assert.equal(r.headers.get("x-sink"), "audio-hud-apps-1");
		assert.equal(r.headers.get("x-sink-desc"), "only spotify");
		assert.deepEqual(rig_last_args(rig), want.pw_record_args);
		assert.deepEqual(links, [...want.links, ["-d", "40"]]);
		/* 3. after the capture is closed, nothing else is linked */
		await sleep_ms(2400);
		assert.equal(rig_calls(rig, "pw-link").length, links.length);
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B8 When pw-record cannot start, then the answer is 500", async () =>
{
	const rig = rig_make(base_scenario());
	const srv = await serve(capture_route({
		exec: rig_exec(rig, true), quantum: async () => 256,
	}));

	try
	{
		const sink = await get(srv.base, "/pcm?tap=track");
		const apps = await get(srv.base, "/pcm?tap=apps&only=spotify");

		assert.equal(sink.status, 500);
		assert.equal(apps.status, 500);
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B9 When tap is not 1-200 printable ASCII characters, then 400 and "
	+ "nothing is started", async () =>
{
	const rig = rig_make(base_scenario());
	const srv = await serve_rig(rig, 256);

	try
	{
		for (const tap of ["%E6%97%A5", "a%0Ab", "a%20b", "x".repeat(201)])
		{
			const r = await get(srv.base, `/pcm?tap=${tap}`);

			assert.equal(r.status, 400, tap);
		}
		assert.equal(rig_calls(rig, "pw-record").length, 0);
	}
	finally
	{
		unserve(srv);
		rig_stop(rig);
	}
});

test("B10 When the client is gone before pw-record has started, then "
	+ "pw-record is stopped at once and no answer is written", async () =>
{
	/* 1. an answer whose client left while the sinks were read */
	const rig = rig_make({ ...base_scenario(), record_keep_ms: 10000 });
	const route = capture_route({
		exec: rig_exec(rig), quantum: async () => 256,
	});
	const req = Object.assign(new EventEmitter(), { destroyed: true });
	const heads: number[] = [];
	const res = Object.assign(new EventEmitter(), {
		destroyed: true,
		writeHead: (status: number) =>
		{
			heads.push(status);
			return res;
		},
		end: () => res,
	});

	/* 2. the route runs; the recorder it started is killed, nothing sent */
	try
	{
		await route.stream?.(req as unknown as IncomingMessage,
			res as unknown as ServerResponse,
			new URL("http://127.0.0.1/pcm?tap=track"));
		const child = rig.children[0];

		assert.ok(child, "pw-record was started");
		await wait_until(() => child.signalCode !== null
			|| child.exitCode !== null, "pw-record to stop");
		assert.equal(child.signalCode, "SIGTERM");
		assert.deepEqual(heads, []);
	}
	finally
	{
		rig_stop(rig);
	}
});
