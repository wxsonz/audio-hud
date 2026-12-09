// Start the real server with fake system programs, in a temp HOME, and talk
// to it. Tests never touch the real session (PROOF-9).
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import
{
	chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { SERVER_ENTRY } from "./subject_server.ts";

const FAKE = `${import.meta.dirname}/server_fake_exec.ts`;
const COMMANDS = [
	"pactl", "pw-metadata", "pw-top", "pw-cli", "pw-dump", "pw-link",
	"pw-record", "easyeffects", "busctl", "gdbus",
];

export type t_scenario = Record<string, unknown>;
export type t_reply =
{
	status: number;
	headers: Record<string, string>;
	body: Buffer;
};
export type t_sse = { event: string; data: string };

export type t_rig =
{
	port: number;
	root: string;
	fake_dir: string;
	proc: ChildProcess;
};

async function free_port(): Promise<number>
{
	return new Promise((resolve, reject) =>
	{
		/* 1. listen on port 0, read the port, close */
		const s = createServer();

		s.listen(0, "127.0.0.1", () =>
		{
			const addr = s.address();

			const port = typeof addr === "object" && addr ? addr.port : 0;

			s.close(() => resolve(port));
		});
		s.on("error", reject);
	});
}

export function write_scenario(rig: t_rig, scenario: t_scenario): void
{
	writeFileSync(`${rig.fake_dir}/scenario.json`, JSON.stringify(scenario));
}

export type t_shims = { root: string; fake_dir: string; bin: string };

/*
 * Shell shims for every program the server starts, on a PATH of their own:
 * each logs its call to <fake_dir>/calls.log and answers from scenario.json.
 * A folder test can use the same shims with
 * exec_create({ PATH: bin, FAKE_DIR: fake_dir }).
 */
export function make_shims(root: string, scenario: t_scenario): t_shims
{
	/* 1. one shim per program, then the scenario */
	const fake_dir = `${root}/fake`;
	const bin = `${root}/bin`;

	for (const d of [fake_dir, bin])
		mkdirSync(d, { recursive: true });
	for (const name of COMMANDS)
	{
		writeFileSync(`${bin}/${name}`,
			`#!/bin/sh\nexec "${process.execPath}" --no-warnings `
			+ `"${FAKE}" ${name} "$@"\n`);
		chmodSync(`${bin}/${name}`, 0o755);
	}
	writeFileSync(`${fake_dir}/scenario.json`, JSON.stringify(scenario));
	return { root, fake_dir, bin };
}

export async function start_rig(
	scenario: t_scenario, before_start?: (root: string) => void): Promise<t_rig>
{
	/* 1. a temp root with the shims and a HOME */
	const root = mkdtempSync(`${tmpdir()}/audio-hud-golden-`);
	const { fake_dir, bin } = make_shims(root, scenario);

	for (const d of [`${root}/home`, `${root}/ee_db`, `${root}/ee_presets`])
		mkdirSync(d, { recursive: true });
	before_start?.(root);
	/* 2. the server, with only the fakes on PATH */
	const port = await free_port();
	const proc = spawn(process.execPath, ["--no-warnings", SERVER_ENTRY], {
		env: {
			PATH: bin,
			HOME: `${root}/home`,
			XDG_CONFIG_HOME: `${root}/config`,
			XDG_DATA_HOME: `${root}/data`,
			XDG_CACHE_HOME: `${root}/cache`,
			EE_DB: `${root}/ee_db`,
			EE_PRESETS: `${root}/ee_presets`,
			FAKE_DIR: fake_dir,
			PORT: String(port),
			/* the update check never reaches GitHub from a test */
			AUDIO_HUD_NO_UPDATE_CHECK: "1",
		},
		stdio: ["ignore", "pipe", "pipe"],
		detached: true,
	});
	const rig: t_rig = { port, root, fake_dir, proc };

	/* 3. wait until it says it listens */
	await new Promise<void>((resolve, reject) =>
	{
		const fail = (): void => reject(new Error("server did not start"));
		const timer = setTimeout(fail, 8000);

		proc.stdout?.on("data", (d: Buffer) =>
		{
			if (d.toString().includes("audio-hud: http://"))
			{
				clearTimeout(timer);
				resolve();
			}
		});
		proc.on("exit", () => reject(new Error("server exited")));
	});
	return rig;
}

export function stop_rig(rig: t_rig): void
{
	try
	{
		process.kill(-(rig.proc.pid ?? 0), "SIGKILL");
	}
	catch
	{
		rig.proc.kill("SIGKILL");
	}
	rmSync(rig.root, { recursive: true, force: true });
}

export function calls(rig: t_rig, cmd?: string):
	{ cmd: string; args: string[] }[]
{
	/* 1. the log, empty when nothing was called yet */
	let text = "";

	try
	{
		text = readFileSync(`${rig.fake_dir}/calls.log`, "utf8");
	}
	catch
	{
		return [];
	}
	const all = text.split("\n").filter(Boolean).map((l) => JSON.parse(l));

	return cmd ? all.filter((c) => c.cmd === cmd) : all;
}

export type t_send_opts =
{
	host?: string;
	headers?: Record<string, string>;
	body?: string;
};

/* an HTTP request with a chosen Host header (fetch() does not allow it) */
export async function send(
	rig: t_rig, method: string, path: string,
	opts: t_send_opts = {}): Promise<t_reply>
{
	/* 1. one request, the whole reply */
	return new Promise((resolve, reject) =>
	{
		const req = request({
			host: "127.0.0.1",
			port: rig.port,
			method,
			path,
			headers: {
				host: opts.host ?? `127.0.0.1:${rig.port}`, ...opts.headers,
			},
		}, (res) =>
		{
			const chunks: Buffer[] = [];

			res.on("data", (c: Buffer) => chunks.push(c));
			res.on("end", () =>
			{
				const headers: Record<string, string> = {};

				for (const [k, v] of Object.entries(res.headers))
					headers[k] = String(v);
				const status = res.statusCode ?? 0;

				resolve({ status, headers, body: Buffer.concat(chunks) });
			});
		});

		req.on("error", reject);
		req.end(opts.body);
	});
}

/* an open /events stream: collects events as they arrive */
export type t_stream =
{
	events: t_sse[];
	wait_for: (count: number, event?: string) => Promise<void>;
	close: () => void;
};

export function open_events(rig: t_rig): t_stream
{
	/* 1. the stream: complete events are cut at blank lines */
	const events: t_sse[] = [];
	const waiters: (() => void)[] = [];
	let buf = "";
	const req = request({
		host: "127.0.0.1",
		port: rig.port,
		path: "/events",
		headers: { host: `127.0.0.1:${rig.port}` },
	}, (res) =>
	{
		res.on("data", (c: Buffer) =>
		{
			buf += c.toString();
			const parts = buf.split("\n\n");

			buf = parts.pop() ?? "";
			for (const part of parts)
			{
				const ev = /^event: (.*)$/m.exec(part);
				const data = /^data: (.*)$/m.exec(part);

				if (ev && data)
					events.push({ event: ev[1], data: data[1] });
			}
			for (const w of waiters.splice(0))
				w();
		});
	});

	req.end();
	/* 2. wait for the n-th event of a name, or time out */
	const wait_for = async (count: number, event?: string): Promise<void> =>
	{
		const deadline = Date.now() + 6000;
		const have = (): number =>
			events.filter((e) => !event || e.event === event).length;

		while (have() < count)
		{
			if (Date.now() > deadline)
				throw new Error(`timeout: ${count} ${event ?? "events"}`);
			await new Promise<void>((resolve) =>
			{
				waiters.push(resolve);
				setTimeout(resolve, 50);
			});
		}
	};

	return { events, wait_for, close: () => req.destroy() };
}

export function sleep_ms(ms: number): Promise<void>
{
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/* poll `check` until it is true (the fake programs answer in a few ms) */
export async function wait_until(
	check: () => boolean, what: string, timeout_ms = 6000): Promise<void>
{
	const deadline = Date.now() + timeout_ms;

	while (!check())
	{
		if (Date.now() > deadline)
			throw new Error(`timeout waiting for ${what}`);
		await sleep_ms(30);
	}
}
