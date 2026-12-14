// Tests of ui/nowplaying, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/nowplaying/index.ts";
import type
{
	t_chain, t_now, t_sources, t_to_worker,
} from "../../../shared/index.ts";
import { lib_store_create } from "../../../lib/index.ts";

type t_handler = (e: { data: string }) => void;

/* a fake /events source and every callback of the deps, recorded */
function make_rig(overrides: { embedded?: boolean; launcher_tap?: string;
	saved_tap?: string; only?: string } = {})
{
	/* 1. the recorders */
	const handlers = new Map<string, t_handler>();
	const posts: t_to_worker[] = [];
	const calls: string[] = [];
	const track_changes: [t_now | null, t_now][] = [];
	const memory = new Map<string, string>();

	if (overrides.saved_tap)
		memory.set("hud.tap", overrides.saved_tap);
	const storage =
	{
		getItem: (k: string) => memory.get(k) ?? null,
		setItem: (k: string, v: string) => void memory.set(k, v),
	};
	const env = { now: 0 };

	/* 2. the player, connected */
	const player = folder.nowplaying_create({
		open_events: () => ({
			addEventListener: (name, fn) => void handlers.set(name, fn),
		}),
		post: (msg) => void posts.push(msg),
		store: lib_store_create("hud", storage),
		launcher_tap: overrides.launcher_tap ?? "",
		only: overrides.only ?? "",
		embedded: overrides.embedded ?? false,
		mark_all: () => void calls.push("mark_all"),
		now_ms: () => env.now,
		on_track_change: (prev, next) => void track_changes.push([prev, next]),
		on_vis: (on) => void calls.push(`vis:${on}`),
		on_chain_change: () => void calls.push("chain_change"),
		on_theme: () => void calls.push("theme"),
		on_update: (text) => void calls.push(`update:${text}`),
		on_look: (text) => void calls.push(`look:${text}`),
		on_boot: (text) => void calls.push(`boot:${text}`),
	});

	player.connect();
	const send = (name: string, value: unknown): void =>
	{
		const data = typeof value === "string" ? value : JSON.stringify(value);

		handlers.get(name)?.({ data });
	};

	return { player, handlers, posts, calls, track_changes, memory, env, send };
}

function make_chain(over: {
	volume_db?: number | null; volume_pct?: number | null; corked?: boolean;
	apps?: t_chain["apps"]; ee_active?: boolean;
} = {}): t_chain
{
	return {
		stream:
		{
			app: "spotify", format: "f32", rate: 48000, channels: 2,
			volumePct: over.volume_pct === undefined ? 50 : over.volume_pct,
			volumeDb: over.volume_db === undefined ? -6 : over.volume_db,
			corked: over.corked ?? false, sink: "s", others: [],
		},
		apps: over.apps ?? [],
		graph: null,
		sink: { name: "s", desc: "", format: "f32", rate: 48000,
			latencyMs: null, xruns: 0 },
		ee:
		{
			present: true, running: true, bypass: false, preset: null,
			plugins: [], source: null, active: over.ee_active ?? false,
			state: "active",
		},
	};
}

function gains(posts: t_to_worker[]): number[]
{
	return posts.flatMap((p) => (p.t === "gain" ? [p.db] : []));
}

test("B1 a new trackid: on_track_change once, reset, volume again", () =>
{
	const { player, posts, track_changes, send } = make_rig();

	send("chain", make_chain());
	send("now", { trackid: "a", status: "Playing" });
	assert.equal(track_changes.length, 1);
	assert.equal(track_changes[0]?.[0], null);
	assert.equal(track_changes[0]?.[1].trackid, "a");
	assert.equal(posts.filter((p) => p.t === "reset").length, 1);
	assert.deepEqual(gains(posts), [6]);

	/* the same track again, and an empty id: no new track */
	send("now", { trackid: "a", status: "Playing", position: 3 });
	send("now", { trackid: "", status: "Playing" });
	assert.equal(track_changes.length, 1);
	assert.equal(posts.filter((p) => p.t === "reset").length, 1);

	send("now", { trackid: "b", status: "Playing" });
	assert.equal(track_changes.length, 2);
	assert.equal(track_changes[1]?.[0]?.trackid, "a");
	assert.equal(player.now().trackid, "b");
});

test("B2 track_pos_s: position plus elapsed, in 0..length, else NaN", () =>
{
	const { player, env, send } = make_rig();

	env.now = 10_000;
	send("now", { status: "Playing", position: 20, at: 7_000, length: 100 });
	assert.equal(player.track_pos_s(), 23);
	env.now = 500_000;
	assert.equal(player.track_pos_s(), 100);

	send("now", { status: "Paused", position: 20, at: 7_000, length: 100 });
	assert.equal(player.track_pos_s(), 20);
	assert.equal(player.is_playing(), false);

	send("now", { status: "Playing", position: -5, at: env.now, length: 100 });
	assert.equal(player.track_pos_s(), 0);

	send("now", { status: "Playing", at: 7_000, length: 100 });
	assert.ok(Number.isNaN(player.track_pos_s()));
});

test("B3 compensation is -volumeDb when Spotify plays alone, else 0", () =>
{
	const { player, posts, send } = make_rig();
	const spotify = { app: "Spotify", node: "spotify", corked: false,
		volumeDb: -6 };
	const firefox = { app: "Firefox", node: "firefox", corked: false,
		volumeDb: 0 };

	send("now", { trackid: "a", status: "Playing" });
	send("chain", make_chain({ apps: [spotify] }));
	assert.equal(player.gain_db(), 6);
	assert.deepEqual(gains(posts), [6]);

	/* the same volume again posts nothing; 0.005 dB is below the step */
	send("chain", make_chain({ apps: [spotify], volume_db: -6.005 }));
	assert.deepEqual(gains(posts), [6]);

	/* another app mixed in */
	send("chain", make_chain({ apps: [spotify, firefox] }));
	assert.equal(player.gain_db(), 0);
	assert.deepEqual(player.mixed_others(), ["Firefox"]);

	/* a corked other app does not count */
	const quiet = { ...firefox, corked: true };

	send("chain", make_chain({ apps: [spotify, quiet] }));
	assert.equal(player.gain_db(), 6);

	/* volume under 1 %, corked, paused, unknown volume */
	send("chain", make_chain({ apps: [spotify], volume_pct: 0.5 }));
	assert.equal(player.gain_db(), 0);
	send("chain", make_chain({ apps: [spotify], volume_db: null }));
	assert.equal(player.gain_db(), 0);
	send("chain", make_chain({ apps: [spotify], corked: true }));
	assert.equal(player.gain_db(), 0);
	send("chain", make_chain({ apps: [spotify] }));
	assert.equal(player.gain_db(), 6);
	send("now", { trackid: "a", status: "Paused" });
	assert.equal(player.gain_db(), 0);
});

test("B3 the compensation needs tap track or an app source", () =>
{
	const chain = make_chain();
	const all: t_sources = { mode: "all", apps: [] };
	const only: t_sources = { mode: "only", apps: ["spotify"] };
	const except: t_sources = { mode: "except", apps: ["spotify"] };

	assert.equal(folder.nowplaying_gain_db(chain, true, "track", all), 6);
	assert.equal(folder.nowplaying_gain_db(chain, true, "heard", all), 0);
	assert.equal(folder.nowplaying_gain_db(chain, true, "heard", only), 6);
	assert.equal(folder.nowplaying_gain_db(null, true, "track", all), 0);

	/* Spotify itself left out of the capture: no compensation */
	const apps = [{ app: "Spotify", node: "spotify", corked: false,
		volumeDb: -6 }];

	assert.equal(folder.nowplaying_gain_db(
		make_chain({ apps }), true, "track", except), 0);
});

test("B4 on_chain_change runs when chain.ee.active flips", () =>
{
	const { player, calls, send } = make_rig();
	const changes = (): number =>
		calls.filter((c) => c === "chain_change").length;

	send("chain", make_chain({ ee_active: false }));
	assert.equal(changes(), 0);
	send("chain", make_chain({ ee_active: true }));
	assert.equal(changes(), 1);
	assert.equal(player.ee_active(), true);
	send("chain", make_chain({ ee_active: true }));
	assert.equal(changes(), 1);
	send("chain", make_chain({ ee_active: false }));
	assert.equal(changes(), 2);
	assert.equal(player.ee_active(), false);
});

test("B5 vis calls on_vis unless embedded; bad JSON is ignored", () =>
{
	const page = make_rig();

	page.send("vis", { on: true });
	page.send("vis", { on: false });
	page.send("vis", "{not json");
	page.send("now", "{not json");
	page.send("chain", "null");
	const vis = page.calls.filter((c) => c.startsWith("vis:"));

	assert.deepEqual(vis, ["vis:true", "vis:false"]);
	assert.equal(page.player.chain(), null);

	const embedded = make_rig({ embedded: true });

	assert.equal(embedded.handlers.has("vis"), false);
	assert.equal(embedded.handlers.has("now"), true);
});

test("B6 set_sources/set_tap restart /pcm, save tap, launcher wins", () =>
{
	const { player, posts, memory } = make_rig();

	player.set_sources({ mode: "only", apps: ["spotify", "mpv"] });
	assert.deepEqual(posts.slice(0, 2), [
		{ t: "reset" },
		{ t: "start", q: "tap=apps&only=spotify%2Cmpv" },
	]);

	player.set_sources({ mode: "all", apps: [] });
	player.set_tap("heard");
	assert.deepEqual(posts.slice(-3, -1), [
		{ t: "reset" },
		{ t: "start", q: "tap=heard" },
	]);
	assert.equal(player.tap(), "heard");
	assert.equal(memory.get("hud.tap"), "heard");

	/* restart_source posts the compensation again even when unchanged */
	const before = gains(posts).length;

	player.restart_source();
	assert.equal(gains(posts).length, before + 1);

	const except: t_sources = { mode: "except", apps: ["a", "b"] };

	const query = folder.nowplaying_source_query("track", except);

	assert.equal(query, "tap=apps&except=a%2Cb");

	assert.equal(make_rig({ saved_tap: "heard" }).player.tap(), "heard");
	assert.equal(make_rig().player.tap(), "track");
	assert.equal(make_rig({ saved_tap: "heard", launcher_tap: "track" })
		.player.tap(), "track");
});

test("B7 a theme event calls on_theme", () =>
{
	const { calls, send } = make_rig();

	send("theme", {});
	assert.deepEqual(calls.filter((c) => c === "theme"), ["theme"]);
});

test("B8 A repeated now of a paused player marks nothing; a change does",
() =>
{
	const r = make_rig();
	const paused: t_now =
		{ status: "Paused", trackid: "t1", position: 5, at: 1000 };
	const marks = (): number => r.calls.filter((c) => c === "mark_all").length;

	r.send("now", paused);
	assert.equal(marks(), 1);
	r.send("now", { ...paused, at: 6000 });
	assert.equal(marks(), 1);
	r.send("now", { ...paused, at: 11000, position: 9 });
	assert.equal(marks(), 2);
	r.send("now", { ...paused, status: "Playing", position: 9, at: 12000 });
	r.send("now", { ...paused, status: "Playing", position: 9, at: 17000 });
	assert.equal(marks(), 4);
});

test("B9 an update event is handed to on_update as its JSON text, a look "
	+ "event to on_look, a boot event to on_boot", () =>
{
	const { calls, send } = make_rig();

	send("update", '{"version":"1.2.0","url":"u"}');
	send("look", '{"tilt":"0"}');
	send("boot", '{"id":"a"}');
	assert.ok(calls.includes('boot:{"id":"a"}'));
	assert.deepEqual(calls.filter((c) => c.startsWith("update:")),
		['update:{"version":"1.2.0","url":"u"}']);
	assert.deepEqual(calls.filter((c) => c.startsWith("look:")),
		['look:{"tilt":"0"}']);
});

test("B10 ?only= apps are the sources for good; what is asked is only "
	+ "kept to be saved", () =>
{
	const { player, posts } = make_rig({ only: "Spotify,,../x, mpv" });
	const only: t_sources = { mode: "only", apps: ["spotify", "mpv"] };
	const asked: t_sources = { mode: "except", apps: ["firefox"] };
	const start = { t: "start", q: "tap=apps&only=spotify%2Cmpv" };

	/* 1. the names, lower case, without what is no app's name */
	assert.equal(player.sources_locked(), true);
	assert.deepEqual(player.sources(), only);
	assert.deepEqual(player.saved_sources(), { mode: "all", apps: [] });
	/* 2. asked for other sources: the capture starts with its own */
	player.set_sources(asked);
	assert.deepEqual(player.sources(), only);
	assert.deepEqual(player.saved_sources(), asked);
	assert.deepEqual(posts.slice(0, 2), [{ t: "reset" }, start]);
	/* 3. no usable name, or none: as before */
	for (const text of ["", "../x", " , "])
	{
		const free = make_rig({ only: text }).player;

		assert.equal(free.sources_locked(), false, text);
		free.set_sources(asked);
		assert.deepEqual(free.sources(), asked);
		assert.deepEqual(free.saved_sources(), asked);
	}
});
