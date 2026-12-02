// Tests of server/tracklog, one per behaviour of its CONTRACT.md (PROOF-2).
// Every test works in its own temp dir; the real data dir is never touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync,
	utimesSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import
{
	tracklog_open, tracklog_routes,
} from "../../../server/tracklog/index.ts";
import type { t_tracklog } from "../../../server/tracklog/index.ts";
import type { t_request } from "../../../server/http/index.ts";
import type { t_track_summary } from "../../../shared/index.ts";

/* a fresh data dir, removed when the test is done */
function temp_dir(): string
{
	return mkdtempSync(`${tmpdir()}/audio-hud-tracklog-`);
}

function play_files(dir: string): string[]
{
	return readdirSync(`${dir}/plays`).sort();
}

type t_call =
{
	method: string;
	path: string;
	body?: string;
	query?: string;
};

/* call one route of the log the way the http folder would */
async function call(
	log: t_tracklog, c: t_call): Promise<{ status: number; json: unknown }>
{
	/* 1. find the route and build the request */
	const route = tracklog_routes(log).find((r) =>
		r.method === c.method && r.path === c.path);
	const req = {
		method: c.method, path: c.path, headers: {},
		query: new URLSearchParams(c.query ?? ""),
		body: async () => c.body ?? "",
	} as t_request;
	/* 2. the reply as plain data */
	const reply = await route?.handler?.(req);

	return {
		status: reply?.status ?? 0,
		json: JSON.parse(String(reply?.body ?? "null")),
	};
}

function get(log: t_tracklog, path: string, query = "")
{
	return call(log, { method: "GET", path, query });
}

function post_log(log: t_tracklog, body: string)
{
	return call(log, { method: "POST", path: "/log", body });
}

function play(
	trackid: string, played_at: number, extra = {}): t_track_summary
{
	return { trackid, played_at, title: "T", artist: "A", ...extra };
}

test("B1 append writes plays/<played_at>-<trackid>.json atomically", async () =>
{
	const dir = temp_dir();
	const log = tracklog_open(dir);
	const lane = { res: 0.5, m: [-20] };
	const summary = play("/com/spotify/track/abc", 100, { I: -14 });

	assert.equal(log.append({ summary, lane } as never), true);
	assert.equal(log.append({ summary, lane } as never), true);
	/* the safe name; the second play of the same name keeps both */
	const names = play_files(dir);

	assert.deepEqual(names, [
		"100-_com_spotify_track_abc-2.json",
		"100-_com_spotify_track_abc.json",
	]);
	const saved = readFileSync(`${dir}/plays/${names[1]}`, "utf8");

	assert.deepEqual(JSON.parse(saved), { summary, lane });
	/* no temp file is left behind */
	assert.equal(readdirSync(`${dir}/plays`).some((n) => n.endsWith(".tmp")),
		false);
	rmSync(dir, { recursive: true });
});

test("B2 a bad body answers 400 {ok:false} and writes nothing", async () =>
{
	const dir = temp_dir();
	const log = tracklog_open(dir);
	const bad = [
		"not json", "null", "{}", '{"summary":5}',
		'{"summary":{"title":"x"}}', '{"summary":{"trackid":7}}',
	];

	for (const body of bad)
	{
		const reply = await post_log(log, body);

		assert.equal(reply.status, 400, body);
		assert.deepEqual(reply.json, { ok: false });
	}
	assert.deepEqual(play_files(dir), []);
	/* a good body is accepted */
	const good = JSON.stringify({ summary: play("a", 5) });
	const reply = await post_log(log, good);

	assert.equal(reply.status, 200);
	assert.deepEqual(reply.json, { ok: true });
	assert.deepEqual(play_files(dir), ["5-a.json"]);
	rmSync(dir, { recursive: true });
});

test("B3 /track counts plays and answers the latest one", async () =>
{
	const dir = temp_dir();
	const log = tracklog_open(dir);
	const lane = (res: number): never => ({ res, m: [] }) as never;

	log.append({ summary: play("a", 30, { I: -16 }), lane: lane(3) } as never);
	log.append({ summary: play("a", 10, { I: -14 }), lane: lane(1) } as never);
	log.append({ summary: play("b", 20), lane: null });
	const reply = await get(log, "/track", "id=a");

	assert.deepEqual(reply.json, {
		plays: 2, last: play("a", 30, { I: -16 }), lane: lane(3),
	});
	/* a tie in played_at: the file written later wins */
	log.append({ summary: play("a", 30, { I: -99 }), lane: lane(9) } as never);
	log.append({ summary: play("a", 30, { I: -98 }), lane: lane(8) } as never);
	const tie = await get(log, "/track", "id=a");

	assert.equal((tie.json as { plays: number }).plays, 4);
	assert.deepEqual((tie.json as { lane: unknown }).lane, lane(8));
	rmSync(dir, { recursive: true });
});

test("B4 an unknown or missing id answers plays 0, last null", async () =>
{
	const dir = temp_dir();
	const log = tracklog_open(dir);
	const empty = { plays: 0, last: null, lane: null };

	log.append({ summary: play("a", 1), lane: null });
	assert.deepEqual((await get(log, "/track", "id=zzz")).json,
		empty);
	assert.deepEqual((await get(log, "/track")).json, empty);
	rmSync(dir, { recursive: true });
});

test("B5 /library lists the latest play of each track, sorted", async () =>
{
	const dir = temp_dir();
	const log = tracklog_open(dir);

	log.append({ summary: play("a", 10, { I: -20, bpm: 100 }), lane: null });
	log.append({ summary: play("a", 30, { I: -12 }), lane: null });
	log.append({ summary: play("b", 20, { I: -9, bpm: "x", LRA: 4 }),
		lane: null });
	log.append({ summary: play("c", 25, { I: -15, LRA: null }), lane: null });
	const reply = await get(log, "/library");
	const lib = reply.json as { n: number; fields: Record<string, number[]> };

	assert.equal(lib.n, 3);
	assert.deepEqual(lib.fields.I, [-15, -12, -9]);
	assert.deepEqual(lib.fields.LRA, [4]);
	assert.deepEqual(lib.fields.bpm, []);
	assert.equal(Object.keys(lib.fields).length, 20);
	/* an empty log: n 0, every field an empty list */
	const other = temp_dir();
	const none = (await get(tracklog_open(other), "/library"))
		.json as { n: number; fields: Record<string, number[]> };

	assert.equal(none.n, 0);
	assert.deepEqual(none.fields.I, []);
	rmSync(dir, { recursive: true });
	rmSync(other, { recursive: true });
});

test("B6 a deleted or stale index is rebuilt from the files", async () =>
{
	const dir = temp_dir();
	const first = tracklog_open(dir);

	first.append({ summary: play("a", 10, { I: -14 }), lane: null });
	first.append({ summary: play("b", 20, { I: -9 }), lane: null });
	const before = await get(first, "/library");
	const track = await get(first, "/track", "id=a");

	/* 1. the index is deleted */
	rmSync(`${dir}/index.sqlite`);
	let again = tracklog_open(dir);

	assert.equal(existsSync(`${dir}/index.sqlite`), true);
	assert.deepEqual((await get(again, "/library")).json, before.json);
	assert.deepEqual((await get(again, "/track", "id=a")).json,
		track.json);
	/* 2. a play file appears behind the index's back, newer than it */
	writeFileSync(`${dir}/plays/30-c.json`,
		JSON.stringify({ summary: play("c", 30, { I: -5 }), lane: null }));
	const old = new Date(Date.now() - 60_000);

	utimesSync(`${dir}/index.sqlite`, old, old);
	assert.ok(statSync(`${dir}/index.sqlite`).mtimeMs
		< statSync(`${dir}/plays/30-c.json`).mtimeMs);
	again = tracklog_open(dir);
	const lib = (await get(again, "/library")).json as { n: number };

	assert.equal(lib.n, 3);
	/* 3. reindex returns the count of good files */
	assert.equal(again.reindex(), 3);
	rmSync(dir, { recursive: true });
});

test("B7 tracks.db rows become play files once, db untouched", async () =>
{
	const dir = temp_dir();
	const db = new DatabaseSync(`${dir}/tracks.db`);

	db.exec("CREATE TABLE tracks(id INTEGER PRIMARY KEY, trackid TEXT, "
		+ "title TEXT, artist TEXT, played_at INTEGER, summary TEXT, "
		+ "lane TEXT)");
	const sql = "INSERT INTO tracks(trackid,title,artist,played_at,summary,"
		+ "lane) VALUES(?,?,?,?,?,?)";
	const lane = JSON.stringify({ res: 0.5, m: [-20] });

	db.prepare(sql).run("a", "One", "X", 10,
		JSON.stringify({ trackid: "a", title: "One", I: -14 }), lane);
	db.prepare(sql).run("b", "Two", "Y", 20,
		JSON.stringify({ trackid: "b", title: "Two", I: -9 }), null);
	db.prepare(sql).run("a", "One", "X", 30,
		JSON.stringify({ trackid: "a", title: "One", I: -16 }), null);
	db.close();
	const bytes = readFileSync(`${dir}/tracks.db`);

	/* 1. one file per row, with the row's played_at, summary and lane */
	const log = tracklog_open(dir);

	assert.deepEqual(play_files(dir), ["10-a.json", "20-b.json", "30-a.json"]);
	const file_a = readFileSync(`${dir}/plays/10-a.json`, "utf8");

	assert.deepEqual(JSON.parse(file_a), {
		summary: { trackid: "a", title: "One", I: -14 },
		lane: { res: 0.5, m: [-20] },
	});
	assert.equal(JSON.parse(readFileSync(`${dir}/plays/20-b.json`, "utf8"))
		.lane, null);
	/* 2. the answers match what the old rows said */
	const reply = await get(log, "/track", "id=a");

	assert.equal((reply.json as { plays: number }).plays, 2);
	assert.deepEqual((reply.json as { last: unknown }).last,
		{ trackid: "a", title: "One", I: -16 });
	/* 3. the old database is byte for byte the same, and a second open
		does not import again */
	assert.deepEqual(readFileSync(`${dir}/tracks.db`), bytes);
	rmSync(`${dir}/index.sqlite`);
	tracklog_open(dir);
	assert.equal(play_files(dir).length, 3);
	assert.deepEqual(readFileSync(`${dir}/tracks.db`), bytes);
	rmSync(dir, { recursive: true });
});

test("B8 a play file that is not JSON is skipped and counted", async () =>
{
	const dir = temp_dir();
	const warnings: string[] = [];
	const log = tracklog_open(dir, () => 0, (m) => warnings.push(m));

	log.append({ summary: play("a", 10, { I: -14 }), lane: null });
	writeFileSync(`${dir}/plays/20-broken.json`, "{ not json");
	writeFileSync(`${dir}/plays/25-nosummary.json`, '{"lane":null}');
	assert.equal(log.reindex(), 1);
	assert.equal(warnings.length, 1);
	assert.match(warnings[0], /2 unreadable/);
	/* an open over the same folder does not crash either */
	const again = tracklog_open(dir);
	const lib = (await get(again, "/library")).json as { n: number };

	assert.equal(lib.n, 1);
	rmSync(dir, { recursive: true });
});

test("B9 /library?tap= counts only plays measured on that tap; a play"
	+ " without a tap is a track play; the reply echoes the tap", async () =>
{
	const dir = temp_dir();
	const log = tracklog_open(dir);

	/* 1. a on track then heard, b on heard, c with no tap (old) */
	log.append({ summary: play("a", 10, { I: -20, tap: "track" }),
		lane: null });
	log.append({ summary: play("a", 30, { I: -12, tap: "heard" }),
		lane: null });
	log.append({ summary: play("b", 20, { I: -9, tap: "heard" }), lane: null });
	log.append({ summary: play("c", 25, { I: -15 }), lane: null });
	type t_lib = { n: number; fields: Record<string, number[]>; tap?: string };
	const on = async (q: string) =>
		(await get(log, "/library", q)).json as t_lib;

	/* 2. each tap sees only its own plays, the latest per track */
	const track = await on("tap=track");
	const heard = await on("tap=heard");
	const apps = await on("tap=apps");

	assert.deepEqual([track.n, track.fields.I, track.tap],
		[2, [-20, -15], "track"]);
	assert.deepEqual([heard.n, heard.fields.I, heard.tap],
		[2, [-12, -9], "heard"]);
	assert.deepEqual([apps.n, apps.fields.I], [0, []]);
	/* 3. no tap: every play, as B5, and no tap in the reply */
	const all = await on("");

	assert.deepEqual([all.n, all.fields.I], [3, [-15, -12, -9]]);
	assert.ok(!("tap" in all));
	rmSync(dir, { recursive: true });
});
