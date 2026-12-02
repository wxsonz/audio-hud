// server/win: Windows now-playing (media.ps1), the apps list (hudcap apps), the
// /pcm capture and the title-bar commands. Contract: CONTRACT.md.
import type { IncomingMessage, ServerResponse } from "node:http";
import { exec_watch } from "../exec/index.ts";
import type { t_exec } from "../exec/index.ts";

/* a child of t_exec.spawn: only server/exec may import node:child_process */
type t_child = ReturnType<t_exec["spawn"]>;
import type { t_reply, t_route_entry } from "../http/index.ts";
import type { t_chain, t_chain_app, t_now } from "../../shared/index.ts";

export type t_win_deps =
{
	exec: t_exec;
	publish: (name: "now" | "chain", json_text: string) => void;
	hudcap_path: string;
	repo_dir: string;
	/* ms epoch; the wall clock when not given (tests pass a fixed one) */
	now_ms?: () => number;
};

export type t_win =
{
	routes: () => t_route_entry[];
	refresh: () => void;
};

/* one entry of `hudcap apps`: an app with a stream, playing or paused */
type t_hudcap_app =
{
	app: string;
	pid: number;
	volume: number;
	active: boolean;
};

/* the line `hudcap apps` prints once a second */
type t_hudcap_apps_line =
{
	device?: unknown;
	rate?: unknown;
	apps?: unknown;
};

type t_win_state =
{
	deps: t_win_deps;
	now_ms: () => number;
	/* last line of media.ps1; null until the first one */
	media: t_now | null;
	apps: t_hudcap_app[];
	device: string;
	rate: number;
	last_chain: string;
	/* the one `hudcap win clip` recorder, if running */
	clip: t_child | null;
};

const TITLE_COMMANDS = ["min", "max", "close", "drag", "clip"];
const JSON_HEADERS = {
	"content-type": "application/json",
	"cache-control": "no-store",
};

export function win_start(deps: t_win_deps): t_win
{
	/* 1. the state; the clock is the wall clock unless one was given */
	const st: t_win_state = {
		deps,
		now_ms: deps.now_ms ?? Date.now,
		media: null,
		apps: [],
		device: "",
		rate: 0,
		last_chain: "",
		clip: null,
	};

	/* 2. the two JSON-line readers: media.ps1 feeds now, apps feeds chain */
	win_watch_lines(st, "powershell.exe", [
		"-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
		`${deps.repo_dir}\\win\\media.ps1`,
	], (j) => win_on_media(st, j as t_now));
	win_watch_lines(st, deps.hudcap_path, ["apps"],
		(j) => win_on_apps(st, j as t_hudcap_apps_line));

	/* 3. what the server uses */
	return {
		routes: () => win_routes(st),
		refresh: () => win_refresh(st),
	};
}

/* a line that is not JSON is dropped (null), as the old reader did */
function win_json(text: string): unknown
{
	try
	{
		return JSON.parse(text);
	}
	catch
	{
		return null;
	}
}

/* one child; each whole stdout line that parses goes to on_json */
function win_watch_lines(
	st: t_win_state, cmd: string, args: string[],
	on_json: (j: unknown) => void): void
{
	/* 1. the text after the last newline, kept for the next chunk */
	let buf = "";

	/* 2. split complete lines off the buffer and read each one */
	exec_watch(st.deps.exec, {
		cmd,
		args,
		on_text: (chunk) =>
		{
			buf += chunk;
			const lines = buf.split("\n");

			buf = lines.pop() ?? "";
			for (const line of lines)
			{
				const j = win_json(line.trim());

				if (j)
					on_json(j);
			}
		},
	});
}

/* the key of a change: `at` ignored, and the position while Playing */
function win_now_key(n: t_now): string
{
	return JSON.stringify({
		...n,
		at: 0,
		position: n.status === "Playing" ? 0 : n.position,
	});
}

function win_stopped(st: t_win_state): t_now
{
	return { status: "Stopped", at: st.now_ms() };
}

/* a media line: publish now only when its key changed */
function win_on_media(st: t_win_state, line: t_now): void
{
	/* 1. the new state, stamped with the time it was read */
	const n: t_now = { player: "spotify", ...line, at: st.now_ms() };
	const changed = win_now_key(n) !== win_now_key(st.media ?? {});

	st.media = n;

	/* 2. a change is published now; media.ps1 prints about once a second */
	if (changed)
		win_refresh(st);
}

/* publish now from the last media line, or a stopped state before one */
function win_refresh(st: t_win_state): void
{
	st.deps.publish("now", JSON.stringify(st.media ?? win_stopped(st)));
}

/* an apps line: keep the device, the rate and the apps, then chain */
function win_on_apps(st: t_win_state, line: t_hudcap_apps_line): void
{
	st.device = String(line.device ?? "");
	st.rate = Number(line.rate) || 0;
	st.apps = Array.isArray(line.apps) ? line.apps : [];
	win_chain(st);
}

/* the chain the page reads: no graph, no volume, Easy Effects off */
function win_chain(st: t_win_state): void
{
	/* 1. Spotify is the first app named so */
	const spot = st.apps.find((a) => /spotify/i.test(String(a.app)));

	/* 2. Windows session volume is not Spotify's own slider, so volumeDb
	   stays null: no volume compensation here */
	const chain: t_chain = {
		stream: spot ? win_stream(st, spot) : null,
		apps: st.apps.map((a): t_chain_app => ({
			app: a.app,
			node: String(a.app).toLowerCase(),
			corked: !a.active,
			volumeDb: null,
			pid: a.pid,
		})),
		graph: null,
		sink: {
			name: st.device,
			desc: st.device,
			format: "float32le",
			rate: st.rate,
			latencyMs: null,
			xruns: 0,
		},
		ee: {
			present: false,
			running: false,
			bypass: null,
			preset: null,
			plugins: [],
			source: null,
			active: false,
			state: "off",
		},
	};

	/* 3. publish only a change */
	const text = JSON.stringify(chain);

	if (text === st.last_chain)
		return;
	st.last_chain = text;
	st.deps.publish("chain", text);
}

function win_stream(st: t_win_state, spot: t_hudcap_app): t_chain["stream"]
{
	return {
		app: spot.app,
		format: "float32le",
		rate: st.rate,
		channels: 2,
		volumePct: Math.round(Number(spot.volume) * 100),
		volumeDb: null,
		corked: !spot.active,
		sink: st.device,
		others: st.apps
			.filter((a) => a !== spot && a.active)
			.map((a) => a.app),
	};
}

/* a hudcap child whose output is not read (it prints nothing we use) */
function win_hudcap(st: t_win_state, args: string[]): t_child
{
	const child = st.deps.exec.spawn(st.deps.hudcap_path, args);

	child.stdout?.resume();
	return child;
}

/* a title-bar command; clip runs at most one recorder at a time */
function win_command(st: t_win_state, cmd: string): void
{
	if (cmd !== "clip")
	{
		win_hudcap(st, ["win", cmd]);
		return;
	}
	if (st.clip === null || st.clip.exitCode !== null)
		st.clip = win_hudcap(st, ["win", "clip"]);
}

function win_ok(): t_reply
{
	return {
		status: 200,
		headers: JSON_HEADERS,
		body: JSON.stringify({ ok: true }),
	};
}

function win_routes(st: t_win_state): t_route_entry[]
{
	/* 1. the routes; POST /win runs a title-bar command, GET only probes */
	return [
		{
			method: "GET",
			path: "/pcm",
			stream: (req, res, url) => win_pcm(st, req, res, url),
		},
		{ method: "GET", path: "/win", handler: () => win_ok() },
		{
			method: "POST",
			path: "/win",
			handler: (req) =>
			{
				const cmd = req.query.get("cmd") ?? "";

				if (TITLE_COMMANDS.includes(cmd))
					win_command(st, cmd);
				return win_ok();
			},
		},
	];
}

/* the app names of one comma list in the query, lower case */
function win_app_list(url: URL, key: string): string[]
{
	return (url.searchParams.get(key) ?? "")
		.toLowerCase()
		.split(",")
		.map((x) => x.trim())
		.filter(Boolean);
}

function win_tap_desc(
	only: string[], except: string[], device: string): string
{
	if (only.length > 0)
		return `only ${only.join(", ")}`;
	if (except.length > 0)
		return `all apps but ${except.join(", ")}`;
	return device;
}

/* hudcap capture: the whole device, or one app's tree in (only) or out */
function win_capture_args(
	app: t_hudcap_app | undefined, only: boolean): string[]
{
	if (app === undefined)
		return ["capture"];
	return ["capture", only ? "include" : "exclude", String(app.pid)];
}

/* the /pcm capture: everything that plays, or one app's tree in or out */
function win_pcm(
	st: t_win_state, req: IncomingMessage, res: ServerResponse,
	url: URL): void
{
	/* 1. the tap and the apps it names; "apps" is the only one with lists */
	const tap = url.searchParams.get("tap") || "track";

	if (!/^[\x21-\x7e]{1,200}$/.test(tap))
	{
		res.writeHead(400).end();
		return;
	}
	const only = tap === "apps" ? win_app_list(url, "only") : [];
	const except = tap === "apps" ? win_app_list(url, "except") : [];
	const want = only.length > 0 ? only : except;

	/* 2. a named app that is not playing yet: 503, the page retries */
	const app = want.length > 0
		? st.apps.find((a) => want.includes(String(a.app).toLowerCase()))
		: undefined;

	if (want.length > 0 && app === undefined)
	{
		res.writeHead(503).end();
		return;
	}

	/* 3. the recorder: hudcap capture, with the app's pid when one is named */
	const args = win_capture_args(app, only.length > 0);
	let rec: t_child;

	try
	{
		rec = st.deps.exec.spawn(st.deps.hudcap_path, args);
	}
	catch
	{
		res.writeHead(500).end();
		return;
	}

	/* 4. the reply: raw PCM, its tap and sink in headers */
	const desc = win_tap_desc(only, except, st.device);

	/* the recorder dies with the client and ends the reply; these come
	 * before the headers, so it never outlives a reply that fails */
	const end = (): void => { rec.kill(); };

	res.on("close", end);
	req.on("close", end);
	rec.on("exit", () => res.end());
	rec.on("error", () => { try { res.end(); } catch { /* gone */ } });
	if (res.destroyed || req.destroyed)
	{
		end();
		return;
	}
	req.socket.setNoDelay(true);
	res.writeHead(200, {
		"content-type": "application/octet-stream",
		"cache-control": "no-store",
		"x-tap": want.length > 0 ? "apps" : tap,
		"x-sink": "wasapi",
		"x-sink-desc": encodeURIComponent(desc).replace(/%20/g, " "),
	});
	rec.stdout?.pipe(res);
}
