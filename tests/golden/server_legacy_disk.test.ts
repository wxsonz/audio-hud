// PROOF-3: where the play log lives on disk TODAY (SQLite is the only truth).
// This pin is EXPECTED to change: decision 005 makes files the truth and the
// database an index. The tracklog card replaces this test; the HTTP shapes in
// server_play_log.json must not change.
import { after, before, describe, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { golden_check } from "./golden.ts";
import { send, start_rig, stop_rig } from "./server_harness.ts";
import type { t_rig } from "./server_harness.ts";
import { base_scenario } from "./server_fixtures.ts";

describe("legacy disk layout", () =>
{
	let rig: t_rig;

	before(async () =>
	{
		rig = await start_rig(base_scenario());
	});
	after(() => stop_rig(rig));

	test("pinned: data/audio-hud/tracks.db, table tracks", async () =>
	{
		/* 1. three plays through the HTTP door */
		const play = (id: string, at: number, I: number): object =>
		{
			const title = id === "a" ? "One" : "Two";
			const artist = id === "a" ? "X" : "Y";

			return { trackid: id, title, artist, played_at: at, I };
		};
		const post = (summary: object, lane?: object): Promise<unknown> =>
		{
			const body = JSON.stringify({ summary, lane });

			return send(rig, "POST", "/log", { body });
		};

		await post(play("a", 10, -14), { res: 0.5, m: [-20] });
		await post(play("b", 20, -9));
		await post(play("a", 30, -16));
		/* 2. what the database holds */
		const db = new DatabaseSync(`${rig.root}/data/audio-hud/tracks.db`);
		const rows = db.prepare("SELECT * FROM tracks ORDER BY id").all();
		const sql = "SELECT sql FROM sqlite_master WHERE name = 'tracks'";
		const schema = db.prepare(sql).get();

		db.close();
		golden_check("server_legacy_disk", { schema, rows });
	});
});
