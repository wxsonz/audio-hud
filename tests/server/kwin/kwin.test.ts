// Tests of server/kwin, one per behaviour of its CONTRACT.md (PROOF-2).
// The B tests run a fake KWin in this file (busctl answers and a gdbus
// stream). The golden tests run the golden harness's fake programs through
// real processes (PROOF-9); their gdbus is a stream, so no process is left.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import { golden_check, golden_read } from "../../golden/golden.ts";
import { base_scenario } from "../../golden/server_fixtures.ts";
import { make_shims } from "../../golden/server_harness.ts";
import { exec_create } from "../../../server/exec/index.ts";
import type { t_exec } from "../../../server/exec/index.ts";
import { kwin_start } from "../../../server/kwin/index.ts";
import type { t_kwin } from "../../../server/kwin/index.ts";
import type { t_reply, t_request } from "../../../server/http/index.ts";

const ON = "{\"on\":true}";
const OFF = "{\"on\":false}";

type t_fake_kwin =
{
	present: boolean;
	current: string;
	desks: string[];
	minimized: boolean;
};

type t_fake_rig =
{
	kwin: t_kwin;
	kw: t_fake_kwin;
	published: string[];
	/* every busctl call made, as its argument text */
	busctl: string[];
	/* the gdbus stdout: the test writes lines here */
	watch: PassThrough;
};

/* a KWin with the HUD on the current desktop */
const KW_ON: t_fake_kwin =
{
	present: true,
	current: "desk-1",
	desks: ["desk-1"],
	minimized: false,
};

/* poll until check() holds, or fail after timeout_ms */
async function wait_for(check: () => boolean, timeout_ms = 3000): Promise<void>
{
	const deadline = Date.now() + timeout_ms;

	while (!check())
	{
		if (Date.now() > deadline)
			throw new Error("timeout waiting for kwin");
		await sleep_ms(10);
	}
}

function sleep_ms(ms: number): Promise<void>
{
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/* busctl's answer for one call, as KWin gives it; "" when KWin is not there */
function fake_busctl(kw: t_fake_kwin, args: string[]): string
{
	/* 1. no KWin: every call fails with no answer */
	if (!kw.present)
		return "";
	/* 2. the answer for the object asked: args[4] is its path */
	const path = args[4];
	const window = {
		resourceClass: { type: "s", data: "chrome-127.0.0.1__-Default" },
		desktops: { type: "as", data: kw.desks },
		minimized: { type: "b", data: kw.minimized },
	};
	const answers: Record<string, unknown> = {
		"/VirtualDesktopManager": {
			type: "v", data: [{ type: "s", data: kw.current }],
		},
		"/WindowsRunner": {
			type: "a(sssida{sv})", data: [[["0_win-1", "audio-hud"]]],
		},
		"/KWin": { type: "a{sv}", data: [window] },
	};

	return JSON.stringify(answers[path] ?? {});
}

/* a stand-in for the gdbus child: its stdout is the watch stream */
function gdbus_child(watch: PassThrough): ChildProcess
{
	const child = Object.assign(new EventEmitter(), { stdout: watch });

	return child as unknown as ChildProcess;
}

/* a fake KWin behind kwin_start: busctl answers from kw, gdbus is `watch` */
function fake_rig(kw: t_fake_kwin): t_fake_rig
{
	/* 1. the fake exec: busctl answers, gdbus is the watch stream */
	const published: string[] = [];
	const busctl: string[] = [];
	const watch = new PassThrough();
	const exec: t_exec =
	{
		run: async (cmd, args) =>
		{
			if (cmd !== "busctl")
				return "";
			busctl.push(args.join(" "));
			return fake_busctl(kw, args);
		},
		spawn: () => gdbus_child(watch),
	};

	/* 2. kwin_start, publishing into the list */
	const kwin = kwin_start({
		exec,
		publish: (_name, text) =>
		{
			published.push(text);
		},
	});

	return { kwin, kw, published, busctl, watch };
}

/* one POST /vis, as Simple Grid sends it */
async function post(kwin: t_kwin, query: string): Promise<t_reply>
{
	/* 1. the request, and the route's handler for it */
	const handler = kwin.route().handler;

	if (!handler)
		throw new Error("route has no handler");
	const req: t_request =
	{
		method: "POST",
		path: "/vis",
		query: new URLSearchParams(query),
		headers: {},
		body: async () => "",
	};

	/* 2. the reply */
	return await handler(req);
}

/* the parts of a reply the golden files keep */
function reply_shape(r: t_reply): Record<string, unknown>
{
	return {
		status: r.status,
		headers: r.headers ?? {},
		body: String(r.body ?? ""),
	};
}

test(
	"B1 When KWin is not there (no answer to current), then vis stays on",
	async () =>
{
	const rig = fake_rig({ ...KW_ON, present: false });

	await wait_for(() => rig.busctl.length >= 1);
	await sleep_ms(50);
	assert.equal(rig.kwin.vis_json(), ON);
	assert.deepEqual(rig.published, []);
});

test(
	"B2 When the HUD window is on another desktop or minimised, then vis " +
	"becomes off",
	async () =>
{
	const other = fake_rig({ ...KW_ON, desks: ["desk-2"] });

	await wait_for(() => other.published.length === 1);
	assert.deepEqual(other.published, [OFF]);

	const minimised = fake_rig({ ...KW_ON, minimized: true });

	await wait_for(() => minimised.published.length === 1);
	assert.deepEqual(minimised.published, [OFF]);
	assert.equal(minimised.kwin.vis_json(), OFF);

	const all_desks = fake_rig({ ...KW_ON, desks: [] });

	await wait_for(() => all_desks.published.length === 1);
	assert.deepEqual(all_desks.published, [ON], "an empty desktop list is all");
});

test(
	"B3 When Simple Grid posts grid=1, then vis is on while any grid is up, " +
	"and the last grid down rechecks the desktop",
	async () =>
{
	const rig = fake_rig({ ...KW_ON, desks: ["desk-2"] });

	await wait_for(() => rig.published.length === 1);
	await post(rig.kwin, "grid=1&s=0");
	assert.deepEqual(rig.published, [OFF, ON]);
	await post(rig.kwin, "grid=1&s=1");
	/* the window moves to the current desktop while the grids are up */
	rig.kw.desks = ["desk-1"];
	const busctl_before = rig.busctl.length;

	await post(rig.kwin, "grid=0&s=0");
	await sleep_ms(80);
	assert.equal(rig.busctl.length, busctl_before,
		"a grid went down while another was still up, and KWin was asked");
	assert.deepEqual(rig.published, [OFF, ON]);
	await post(rig.kwin, "grid=0&s=1");
	/* stale OFF is published at once (the grids are down), then the recheck
	   finds the window on this desktop */
	await wait_for(() => rig.published.length === 4);
	assert.deepEqual(rig.published, [OFF, ON, OFF, ON]);
	assert.equal(rig.kwin.vis_json(), ON);
});

test("B4 When the value did not change, then nothing is published", async () =>
{
	const rig = fake_rig({ ...KW_ON });

	await wait_for(() => rig.published.length === 1);
	rig.kwin.recheck();
	rig.kwin.recheck();
	await post(rig.kwin, "grid=1&s=0");
	await sleep_ms(80);
	assert.deepEqual(rig.published, [ON]);
});

test(
	"B5 When no client is connected, then no check runs on a timer; a check " +
	"runs on currentChanged and on connect only",
	async () =>
{
	const rig = fake_rig({ ...KW_ON });

	await wait_for(() => rig.published.length === 1);
	const idle = rig.busctl.length;

	await sleep_ms(400);
	assert.equal(rig.busctl.length, idle, "a check ran with no timer due");
	rig.watch.write("/VirtualDesktopManager: x.Other ('x')\n");
	await sleep_ms(80);
	assert.equal(rig.busctl.length, idle, "a line that is not currentChanged");
	rig.watch.write("/VirtualDesktopManager: x.currentChanged ('x')\n");
	await wait_for(() => rig.busctl.length > idle);
	const switched = rig.busctl.length;

	rig.kwin.recheck();
	await wait_for(() => rig.busctl.length > switched);
});

/* the real fake programs of the golden harness, but gdbus is a stream here */
function with_gdbus_stub(inner: t_exec, done: () => void): t_exec
{
	return {
		run: async (cmd, args, timeout_ms) =>
		{
			const out = await inner.run(cmd, args, timeout_ms);

			done();
			return out;
		},
		spawn: (cmd, args) => cmd === "gdbus"
			? gdbus_child(new PassThrough())
			: inner.spawn(cmd, args),
	};
}

test("golden server_vis_kwin: vis with KWin, grids up and down", async () =>
{
	const root = mkdtempSync(join(tmpdir(), "kwin-golden-"));

	try
	{
		const scenario = {
			...base_scenario(),
			kwin: { current: "desk-1", window_desks: ["desk-2"] },
		};
		const shims = make_shims(root, scenario);
		let finished = 0;
		const exec = with_gdbus_stub(
			exec_create({ PATH: shims.bin, FAKE_DIR: shims.fake_dir }),
			() =>
			{
				finished += 1;
			});
		const published: string[] = [];
		const kwin = kwin_start({
			exec,
			publish: (_name, text) =>
			{
				published.push(text);
			},
		});

		/* the start-up check: busctl Get, Match, getWindowInfo */
		await wait_for(() => published.length === 1);
		const initial = [kwin.vis_json()];
		const from = published.length;
		const seen = (): string[] => [...initial, ...published.slice(from)];
		const out: Record<string, unknown> = { initial };

		out.grid_up = reply_shape(await post(kwin, "grid=1&s=0"));
		out.after_grid_up = seen();
		out.grid_two_screens = reply_shape(await post(kwin, "grid=1&s=1"));
		out.grid_down_one = reply_shape(await post(kwin, "grid=0&s=0"));
		out.after_one_screen_down = seen();
		/* the last grid down: vis off at once, then the desktop check (Get and
		   getWindowInfo, the window is known) */
		const before = finished;

		out.grid_down_all = reply_shape(await post(kwin, "grid=0&s=1"));
		await wait_for(() => finished >= before + 2, 8000);
		out.after_grid_down = seen();
		golden_check("server_vis_kwin", out);
	}
	finally
	{
		rmSync(root, { recursive: true, force: true });
	}
});

test("golden server_vis_no_kwin: unknown KWin stays visible", async () =>
{
	const root = mkdtempSync(join(tmpdir(), "kwin-golden-"));

	try
	{
		const shims = make_shims(root, base_scenario());
		let finished = 0;
		const exec = with_gdbus_stub(
			exec_create({ PATH: shims.bin, FAKE_DIR: shims.fake_dir }),
			() =>
			{
				finished += 1;
			});
		const published: string[] = [];
		const kwin = kwin_start({
			exec,
			publish: (_name, text) =>
			{
				published.push(text);
			},
		});

		/* the one check asks for the current desktop, and KWin is not there */
		await wait_for(() => finished >= 1);
		assert.deepEqual(published, []);
		golden_check("server_vis_no_kwin", [kwin.vis_json()]);
		assert.deepEqual(golden_read("server_vis_no_kwin"), [ON]);
	}
	finally
	{
		rmSync(root, { recursive: true, force: true });
	}
});

test(
	"B6 When s is not 1-64 printable ASCII characters, or a 17th screen " +
	"posts grid=1, then 400 and nothing changes",
	async () =>
{
	const rig = fake_rig({ ...KW_ON });

	await wait_for(() => rig.published.length === 1);
	/* 1. bad names */
	for (const s of ["", "a%20b", "%E6%97%A5", "x".repeat(65)])
		assert.equal((await post(rig.kwin, `grid=1&s=${s}`)).status, 400, s);
	/* 2. 16 screens fit; the 17th does not, a known one still goes down */
	for (let i = 0; i < 16; i++)
		assert.equal((await post(rig.kwin, `grid=1&s=S${i}`)).status, 200);
	assert.equal((await post(rig.kwin, "grid=1&s=S16")).status, 400);
	assert.equal((await post(rig.kwin, "grid=0&s=S3")).status, 200);
	assert.equal((await post(rig.kwin, "grid=1&s=S16")).status, 200);
});
