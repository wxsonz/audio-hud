// PROOF-3: where the play log lives on disk TODAY (SQLite is the only truth).
// This pin is EXPECTED to change: decision 005 makes files the truth and the
// database an index. The tracklog card replaces this test; the HTTP shapes in
// server_play_log.json must not change.
import { after, before, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { golden_check } from "./golden.ts";
import { send, start_rig, stop_rig } from "./server_harness.ts";
import type { t_rig } from "./server_harness.ts";
import { base_scenario } from "./server_fixtures.ts";

let rig: t_rig;

before(async () =>
{
	rig = await start_rig(base_scenario());
});
after(() => stop_rig(rig));

test("pinned legacy disk layout: data/audio-hud/tracks.db, table tracks", async () =>
{
	const post = (summary: object, lane?: object): Promise<unknown> =>
		send(rig, "POST", "/log", { body: JSON.stringify({ summary, lane }) });

	await post({ trackid: "a", title: "One", artist: "X", played_at: 10, I: -14 },
		{ res: 0.5, m: [-20] });
	await post({ trackid: "b", title: "Two", artist: "Y", played_at: 20, I: -9 });
	await post({ trackid: "a", title: "One", artist: "X", played_at: 30, I: -16 });
	const db = new DatabaseSync(`${rig.root}/data/audio-hud/tracks.db`);
	const rows = db.prepare("SELECT * FROM tracks ORDER BY id").all();
	const schema = db.prepare(
		"SELECT sql FROM sqlite_master WHERE name = 'tracks'").get();

	db.close();
	golden_check("server_legacy_disk", { schema, rows });
});
