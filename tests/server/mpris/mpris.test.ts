// Tests of server/mpris, one per behaviour of its CONTRACT.md (PROOF-2).
// The player is a fake exec: busctl answers from a text the test sets, and
// gdbus is a fake child the test writes lines to. No real session is touched.
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { golden_read } from "../../golden/golden.ts";
import { mpris } from "../../golden/server_fixtures.ts";
import type { t_exec } from "../../../server/exec/index.ts";
import type { t_mpris_deps } from "../../../server/mpris/index.ts";
import {
	mpris_now_key, mpris_read_now, mpris_start,
} from "../../../server/mpris/index.ts";

const PLAYER = "org.mpris.MediaPlayer2.spotify";

type t_fake_child = EventEmitter & { stdout: EventEmitter };

type t_answer =
{
	/* the GetAll answer for any player not in players */
	text: string;
	/* the ListNames answer */
	names: string;
	/* a GetAll answer per bus name */
	players: Record<string, string>;
};

type t_rig =
{
	exec: t_exec;
	answer: t_answer;
	calls: string[];
	children: t_fake_child[];
	/* the bus name each gdbus watch was started on, in order */
	watches: string[];
	published: string[];
	clock: { ms: number };
	listening: { on: boolean };
	deps: t_mpris_deps;
};

/* the bus name a busctl call addresses: the 4th argument of call */
function busctl_dest(args: string[]): string
{
	return args[3] ?? "";
}

/* busctl's answer: ListNames is answer.names, GetAll is the player's own */
function busctl_answer(answer: t_answer, args: string[]): string
{
	if (args.includes("ListNames"))
		return answer.names;
	return answer.players[busctl_dest(args)] ?? answer.text;
}

/* a rig: busctl answers, gdbus is a child, publish is recorded */
function make_rig(): t_rig
{
	const answer: t_answer = { text: "", names: "", players: {} };
	const calls: string[] = [];
	const children: t_fake_child[] = [];
	const watches: string[] = [];
	const published: string[] = [];
	const clock = { ms: 1000 };
	const listening = { on: true };
	/* 1. the fake bus: busctl answers, gdbus is a child */
	const exec: t_exec = {
		run: async (cmd: string, args: string[]) =>
		{
			calls.push(cmd);
			return busctl_answer(answer, args);
		},
		spawn: (cmd: string, args: string[]) =>
		{
			calls.push(cmd);
			watches.push(args[args.indexOf("--dest") + 1] ?? "");
			const child = Object.assign(new EventEmitter(), {
				stdout: new EventEmitter(),
				kill: () => undefined,
			});

			children.push(child);
			return child as unknown as ChildProcess;
		},
	};
	/* 2. the rest of the world: publish, the clock, the clients */
	const deps: t_mpris_deps = {
		exec,
		publish: (_name, json_text) =>
		{
			published.push(json_text);
		},
		player_name: PLAYER,
		has_clients: () => listening.on,
		now_ms: () => clock.ms,
	};

	return {
		exec, answer, calls, children, watches, published, clock, listening,
		deps,
	};
}

/* poll until check() holds, or fail after timeout_ms */
async function wait_for(check: () => boolean, timeout_ms = 1000): Promise<void>
{
	const deadline = Date.now() + timeout_ms;

	while (!check())
	{
		if (Date.now() > deadline)
			throw new Error("timeout waiting for the player");
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}

/* a PropertiesChanged line as gdbus monitor prints it */
const CHANGED_LINE = "/org/mpris/MediaPlayer2: "
	+ "org.freedesktop.DBus.Properties.PropertiesChanged ('player', {}, [])\n";

function busctl_calls(rig: t_rig): number
{
	return rig.calls.filter((c) => c === "busctl").length;
}

test(
	"B1 When the player does not answer, then now is " +
	"{\"status\":\"Stopped\",\"at\":<ms>}",
	async () =>
{
	const rig = make_rig();

	rig.clock.ms = 4321;
	rig.answer.text = "";
	mpris_start(rig.deps);
	await wait_for(() => rig.published.length === 1);
	assert.equal(rig.published[0], "{\"status\":\"Stopped\",\"at\":4321}");
});

test(
	"B2 When GetAll answers (the fixture of server_fixtures.ts), then now " +
	"equals server_events_initial.json key now (at ignored)",
	async () =>
{
	const rig = make_rig();

	rig.answer.text = JSON.stringify(mpris("Playing", 42000000));
	const got = await mpris_read_now(rig.exec, PLAYER, () => 0);
	const want = (golden_read("server_events_initial") as { now: unknown }).now;

	assert.equal(JSON.stringify({ ...got, at: 0 }), JSON.stringify(want));
});

test(
	"B3 When artist is an array, then it is joined with \", \"; lengths and " +
	"positions are microseconds / 1e6 seconds",
	async () =>
{
	const rig = make_rig();

	rig.answer.text = JSON.stringify({ type: "a{sv}", data: [{
		PlaybackStatus: { type: "s", data: "Paused" },
		Position: { type: "x", data: 1500000 },
		Metadata: { type: "a{sv}", data: {
			"xesam:artist": { type: "as", data: ["A", "B"] },
			"mpris:length": { type: "t", data: 3000000 },
		} },
	}] });
	const joined = await mpris_read_now(rig.exec, PLAYER, () => 0);

	assert.equal(joined.artist, "A, B");
	assert.equal(joined.position, 1.5);
	assert.equal(joined.length, 3);

	rig.answer.text = JSON.stringify({ type: "a{sv}", data: [{
		PlaybackStatus: { type: "s", data: "Playing" },
		Position: { type: "x", data: 0 },
		Metadata: { type: "a{sv}", data: {
			"xesam:artist": { type: "s", data: "Solo" },
		} },
	}] });
	const solo = await mpris_read_now(rig.exec, PLAYER, () => 0);

	assert.equal(solo.artist, "Solo");
});

test(
	"B4 When only at or the position of a playing track moved, then the " +
	"change key ignores them; a forced refresh always publishes",
	async () =>
{
	const base = { player: "spotify", status: "Playing", title: "T" };

	assert.equal(
		mpris_now_key({ ...base, position: 42, at: 1000 }),
		mpris_now_key({ ...base, position: 43, at: 2000 }));
	assert.notEqual(
		mpris_now_key({ ...base, status: "Paused", position: 42, at: 1 }),
		mpris_now_key({ ...base, status: "Paused", position: 43, at: 1 }));

	/* a forced refresh publishes the same state again */
	const rig = make_rig();

	rig.answer.text = JSON.stringify(mpris("Playing", 42000000));
	const handle = mpris_start(rig.deps);

	await wait_for(() => rig.published.length === 1);
	handle.refresh();
	await wait_for(() => rig.published.length === 2);
	handle.refresh();
	await wait_for(() => rig.published.length === 3);
	assert.equal(rig.published[1], rig.published[0]);
});

test(
	"B5 When a PropertiesChanged line arrives, then a refresh runs within " +
	"100 ms and publishes the new state",
	async () =>
{
	const rig = make_rig();

	rig.answer.text = JSON.stringify(mpris("Playing", 42000000));
	mpris_start(rig.deps);
	await wait_for(() => rig.published.length === 1);

	rig.answer.text = JSON.stringify(mpris("Paused", 90000000));
	rig.children[0]?.stdout.emit("data", Buffer.from(CHANGED_LINE));
	await wait_for(() => rig.published.length === 2, 100);

	const golden = golden_read("server_events_now_change") as string[];
	const got = { ...JSON.parse(rig.published[1] ?? "{}"), at: 0 };

	assert.equal(JSON.stringify(got), golden[1]);
});

test(
	"B6 When no client is connected, then no 5 s timer wakes up",
	async (t) =>
{
	const rig = make_rig();

	rig.listening.on = false;
	rig.answer.text = JSON.stringify(mpris("Playing", 42000000));
	const handle = mpris_start(rig.deps);

	await wait_for(() => rig.published.length === 1);
	t.mock.timers.enable({ apis: ["setInterval"] });

	/* nobody listens: twenty seconds pass and only the start-up read ran */
	t.mock.timers.tick(20000);
	assert.equal(busctl_calls(rig), 1);

	/* a client's refresh arms the timers; once it is gone, they stop. The
	   refresh is one ListNames (the choice) and one GetAll (the read) */
	rig.listening.on = true;
	handle.refresh();
	await wait_for(() => rig.published.length === 2);
	assert.equal(busctl_calls(rig), 3);
	rig.listening.on = false;
	t.mock.timers.tick(5000);
	t.mock.timers.tick(20000);
	assert.equal(busctl_calls(rig), 3);
});

test(
	"B7 When refreshes come while a read is running, then one more read " +
	"runs after it and publishes",
	async () =>
{
	/* 1. busctl answers only when the test lets it */
	const rig = make_rig();
	const gate: (() => void)[] = [];

	rig.exec.run = async (cmd: string) =>
	{
		rig.calls.push(cmd);
		await new Promise<void>((resolve) => gate.push(resolve));
		return rig.answer.text;
	};
	rig.answer.text = JSON.stringify(mpris("Playing", 0));
	mpris_start(rig.deps);
	await wait_for(() => gate.length === 1);
	/* 2. the track changes during the start-up read: two change lines */
	rig.children[0].stdout.emit("data", CHANGED_LINE + CHANGED_LINE);
	await new Promise((resolve) => setTimeout(resolve, 100));
	gate.shift()?.();
	await wait_for(() => rig.published.length === 1);
	assert.match(rig.published[0], /"status":"Playing"/);
	rig.answer.text = JSON.stringify(mpris("Paused", 0));
	/* 3. exactly one more read, and it publishes the new state */
	await wait_for(() => gate.length === 1);
	gate.shift()?.();
	await wait_for(() => rig.published.length === 2);
	await new Promise((resolve) => setTimeout(resolve, 100));
	assert.equal(busctl_calls(rig), 2);
	assert.match(rig.published[1], /"status":"Paused"/);
});

const FIREFOX = "org.mpris.MediaPlayer2.firefox";
const VLC = "org.mpris.MediaPlayer2.vlc";

/* busctl's ListNames answer: one array of bus names */
function names_json(names: string[]): string
{
	const list = ["org.freedesktop.DBus", ...names];

	return JSON.stringify({ type: "as", data: [list] });
}

/* a GetAll answer for a player with this status */
function player_json(status: string): string
{
	return JSON.stringify(mpris(status, 1000000));
}

test(
	"B8 When several players are on the bus, then Spotify is chosen even "
	+ "when another one is Playing",
	async () =>
{
	const rig = make_rig();

	rig.answer.names = names_json([FIREFOX, PLAYER, VLC]);
	rig.answer.players[FIREFOX] = player_json("Playing");
	rig.answer.players[PLAYER] = player_json("Paused");
	const handle = mpris_start(rig.deps);

	await wait_for(() => rig.published.length === 1);
	handle.refresh();
	await wait_for(() => rig.published.length === 2);

	const now = JSON.parse(rig.published[1] ?? "{}");

	assert.equal(now.player, "spotify");
	assert.equal(now.status, "Paused");
	assert.equal(rig.watches.at(-1), PLAYER);
});

test(
	"B9 When Spotify is absent, then the Playing player is chosen, else the " +
	"first name listed; now names it and the watch follows it",
	async () =>
{
	const rig = make_rig();

	rig.answer.names = names_json([VLC, FIREFOX]);
	rig.answer.players[VLC] = player_json("Paused");
	rig.answer.players[FIREFOX] = player_json("Paused");
	const handle = mpris_start(rig.deps);

	await wait_for(() => rig.published.length === 1);
	handle.refresh();
	await wait_for(() => rig.published.length === 2);
	assert.equal(JSON.parse(rig.published[1] ?? "{}").player, "vlc");
	assert.equal(rig.watches.at(-1), VLC);

	/* firefox starts playing: it is chosen and the watch moves to it */
	rig.answer.players[FIREFOX] = player_json("Playing");
	handle.refresh();
	await wait_for(() => rig.published.length === 3);

	const now = JSON.parse(rig.published[2] ?? "{}");

	assert.equal(now.player, "firefox");
	assert.equal(now.status, "Playing");
	assert.equal(rig.watches.at(-1), FIREFOX);
});

test(
	"B10 When the playing player changes, then the choice follows within a " +
	"3 s re-pick while a client listens",
	async (t) =>
{
	const rig = make_rig();

	rig.answer.names = names_json([FIREFOX, VLC]);
	rig.answer.players[FIREFOX] = player_json("Playing");
	rig.answer.players[VLC] = player_json("Paused");
	const handle = mpris_start(rig.deps);

	t.mock.timers.enable({ apis: ["setInterval"] });
	await wait_for(() => rig.published.length === 1);
	handle.refresh();
	await wait_for(() => rig.published.length === 2);
	assert.equal(JSON.parse(rig.published[1] ?? "{}").player, "firefox");

	/* vlc starts playing and firefox pauses; the next re-pick (3 s) follows */
	rig.answer.players[FIREFOX] = player_json("Paused");
	rig.answer.players[VLC] = player_json("Playing");
	t.mock.timers.tick(3000);
	await wait_for(() => rig.published.length === 3);

	assert.equal(JSON.parse(rig.published[2] ?? "{}").player, "vlc");
	assert.equal(rig.watches.at(-1), VLC);
});

test(
	"B11 When ListNames fails, then the Spotify name is used, as before the " +
	"choice existed",
	async () =>
{
	const rig = make_rig();

	rig.answer.names = "";
	rig.answer.text = player_json("Playing");
	rig.answer.players[FIREFOX] = player_json("Playing");
	const handle = mpris_start(rig.deps);

	await wait_for(() => rig.published.length === 1);
	handle.refresh();
	await wait_for(() => rig.published.length === 2);

	assert.equal(JSON.parse(rig.published[1] ?? "{}").player, "spotify");
	assert.equal(rig.watches.every((w) => w === PLAYER), true);
});
