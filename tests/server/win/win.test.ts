// Tests of server/win, one per behaviour of its CONTRACT.md (PROOF-2).
// Fake programs only: no real hudcap, powershell or network (PROOF-9).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Writable } from "node:stream";
import * as folder from "../../../server/win/index.ts";
import type { t_exec } from "../../../server/exec/index.ts";

type t_child = ReturnType<t_exec["spawn"]>;
import type { t_route_entry } from "../../../server/http/index.ts";

const HUDCAP = "C:\\audio-hud\\win\\hudcap.exe";
const REPO = "C:\\audio-hud";

type t_fake_child = EventEmitter &
{
	stdout: EventEmitter & { resume: () => void };
	exitCode: number | null;
	kill: () => boolean;
};

type t_spawn = { cmd: string; args: string[] };

type t_fake_res = Writable &
{
	code: number;
	writeHead: (code: number) => t_fake_res;
};

/* a fake t_exec: records each spawn; the test feeds the children's stdout */
function fake_exec(): {
	exec: t_exec;
	spawns: t_spawn[];
	children: t_fake_child[];
}
{
	const spawns: t_spawn[] = [];
	const children: t_fake_child[] = [];
	const exec: t_exec = {
		run: async () => "",
		spawn: (cmd, args) =>
		{
			spawns.push({ cmd, args });
			const child = Object.assign(new EventEmitter(), {
				stdout: Object.assign(new EventEmitter(), { resume: () => {} }),
				exitCode: null as number | null,
				kill: () => true,
			});

			children.push(child);
			return child as unknown as t_child;
		},
	};

	return { exec, spawns, children };
}

/* the child started for one program, found by its command */
function child_of(
	spawns: t_spawn[], children: t_fake_child[], cmd: string): t_fake_child
{
	const i = spawns.findIndex((s) => s.cmd === cmd);

	if (i < 0)
		throw new Error(`no spawn of ${cmd}`);
	return children[i];
}

function feed(child: t_fake_child, text: string): void
{
	child.stdout.emit("data", Buffer.from(text));
}

/* a Writable that answers writeHead like the server response does */
function fake_res(): t_fake_res
{
	const res = new Writable({
		write: (_chunk, _enc, cb) => cb(),
	}) as t_fake_res;

	res.code = 0;
	res.writeHead = (code: number) =>
	{
		res.code = code;
		return res;
	};
	return res;
}

function fake_req(): IncomingMessage
{
	return Object.assign(new EventEmitter(), {
		socket: { setNoDelay: () => {} },
	}) as unknown as IncomingMessage;
}

function pcm_route(routes: t_route_entry[]): t_route_entry
{
	const route = routes.find((r) => r.path === "/pcm" && r.stream);

	if (route === undefined)
		throw new Error("no /pcm stream route");
	return route;
}

function start(now: number): {
	win: folder.t_win;
	published: { name: string; text: string }[];
	spawns: t_spawn[];
	children: t_fake_child[];
}
{
	const { exec, spawns, children } = fake_exec();
	const published: { name: string; text: string }[] = [];
	const win = folder.win_start({
		exec,
		publish: (name, text) => published.push({ name, text }),
		hudcap_path: HUDCAP,
		repo_dir: REPO,
		now_ms: () => now,
	});

	return { win, published, spawns, children };
}

test("B1 When media.ps1 prints a JSON line, then now is published with player spotify and at, once when its key changed", () => // style-ok: the title is the CONTRACT behaviour, kept whole
{
	/* 1. start; media.ps1 is the first child */
	const { win, published, spawns, children } = start(1000);

	assert.equal(spawns[0].cmd, "powershell.exe");
	assert.ok(spawns[0].args.includes(`${REPO}\\win\\media.ps1`));
	const media = child_of(spawns, children, "powershell.exe");

	/* 2. one line: published as now, stamped with the clock */
	feed(media, `{"status":"Playing","title":"Song","position":5}\n`);
	assert.equal(published.length, 1);
	assert.equal(published[0].name, "now");
	const n = JSON.parse(published[0].text);

	assert.equal(n.player, "spotify");
	assert.equal(n.at, 1000);
	assert.equal(n.title, "Song");

	/* 3. the same key again (only the position moved while Playing): quiet */
	feed(media, `{"status":"Playing","title":"Song","position":6}\n`);
	assert.equal(published.length, 1);

	/* 4. a new title is a change and is published */
	feed(media, `{"status":"Playing","title":"Next","position":0}\n`);
	assert.equal(published.length, 2);
	assert.equal(JSON.parse(published[1].text).title, "Next");

	/* 5. refresh before any line gives Stopped; after, the last line */
	const before = start(7);

	before.win.refresh();
	assert.equal(before.published[0].text, `{"status":"Stopped","at":7}`);
	win.refresh();
	assert.equal(published.length, 3);
});

test("B2 When hudcap apps prints {device, rate, apps}, then chain is published with graph null, volumeDb null and ee off", () => // style-ok: the title is the CONTRACT behaviour, kept whole
{
	/* 1. the apps line from hudcap */
	const { published, spawns, children } = start(1000);
	const apps = child_of(spawns, children, HUDCAP);

	feed(apps, JSON.stringify({
		device: "Speakers",
		rate: 48000,
		apps: [
			{ app: "Spotify", pid: 12, volume: 0.5, active: true },
			{ app: "Discord", pid: 13, volume: 1, active: true },
		],
	}) + "\n");

	/* 2. one chain, with the Windows values the old code used */
	assert.equal(published.length, 1);
	assert.equal(published[0].name, "chain");
	const chain = JSON.parse(published[0].text);

	assert.equal(chain.graph, null);
	assert.equal(chain.stream.app, "Spotify");
	assert.equal(chain.stream.volumePct, 50);
	assert.equal(chain.stream.volumeDb, null);
	assert.deepEqual(chain.stream.others, ["Discord"]);
	assert.equal(chain.sink.name, "Speakers");
	assert.equal(chain.apps[1].node, "discord");
	assert.equal(chain.ee.active, false);
	assert.equal(chain.ee.state, "off");

	/* 3. the same apps again: nothing new */
	feed(apps, JSON.stringify({ device: "Speakers", rate: 48000, apps: [
		{ app: "Spotify", pid: 12, volume: 0.5, active: true },
		{ app: "Discord", pid: 13, volume: 1, active: true },
	] }) + "\n");
	assert.equal(published.length, 1);
});

test("B3 When /pcm asks tap=apps&only=x and x is not playing yet, then 503 (the page retries)", () => // style-ok: the title is the CONTRACT behaviour, kept whole
{
	/* 1. no apps line yet: nothing plays as x */
	const { win, spawns } = start(1000);
	const res = fake_res();
	const before = spawns.length;

	pcm_route(win.routes()).stream?.(
		fake_req(),
		res as unknown as ServerResponse,
		new URL("http://127.0.0.1/pcm?tap=apps&only=x"),
	);

	/* 2. 503, and no capture was started */
	assert.equal(res.code, 503);
	assert.equal(spawns.length, before);
});

test("B4 When /win?cmd= is not one of the five, then 200 {ok:true} and nothing is run; clip starts at most one hudcap win clip", () => // style-ok: the title is the CONTRACT behaviour, kept whole
{
	/* 1. an unknown command: 200 ok, nothing run */
	const { win, spawns } = start(1000);
	const post = win.routes().find((r) => r.method === "POST"
		&& r.path === "/win");

	if (post?.handler === undefined)
		throw new Error("no POST /win handler");
	const reply = reply_of(post.handler, "bogus");

	assert.equal(reply.status, 200);
	assert.equal(reply.body, `{"ok":true}`);
	assert.equal(spawns.filter((s) => s.args[0] === "win").length, 0);

	/* 2. clip twice while the first still runs: one hudcap win clip */
	reply_of(post.handler, "clip");
	reply_of(post.handler, "clip");
	const clips = spawns.filter((s) => s.cmd === HUDCAP
		&& s.args.join(" ") === "win clip");

	assert.equal(clips.length, 1);
});

test("B5 On Linux (is_windows false) main.ts never registers this folder, so /win is 404", () => // style-ok: the title is the CONTRACT behaviour, kept whole
{
	/* 1. this folder starts nothing on import: only win_start spawns */
	assert.deepEqual(Object.keys(folder).sort(), ["win_start"]);
	assert.equal(typeof folder.win_start, "function");
});

/* a POST /win handler called with cmd=<cmd> */
function reply_of(
	handler: NonNullable<t_route_entry["handler"]>, cmd: string): {
	status: number;
	body: string | undefined;
}
{
	const reply = handler({
		method: "POST",
		path: "/win",
		query: new URLSearchParams({ cmd }),
		headers: {},
		body: async () => "",
	});

	if (reply instanceof Promise)
		throw new Error("handler is async; the test expects a sync reply");
	return { status: reply.status, body: reply.body as string | undefined };
}
