// The SQLite index over the play files (derived, rebuildable: FLOW-8). It
// holds the summary and lane text so /track and /library never read files.
import { DatabaseSync } from "node:sqlite";
import { LIBRARY_FIELDS } from "../../shared/index.ts";
import type
{
	t_library_reply, t_play_record, t_track_reply, t_track_summary,
	t_lane_json,
} from "../../shared/index.ts";

export type t_index_entry =
{
	file: string;
	played_at: number;
	record: t_play_record;
};

/* newest last: time, then name length (so x-2.json is after x.json and
	x-10.json after x-9.json), then name */
const ORDER_ASC = "ORDER BY played_at, length(file), file";
const ORDER_DESC = "ORDER BY played_at DESC, length(file) DESC, file DESC";

export function index_open(path: string): DatabaseSync
{
	const db = new DatabaseSync(path);

	index_create(db);
	return db;
}

function index_create(db: DatabaseSync): void
{
	db.exec("CREATE TABLE IF NOT EXISTS plays("
		+ "file TEXT PRIMARY KEY, trackid TEXT, played_at INTEGER, "
		+ "summary TEXT, lane TEXT)");
}

export function index_count(db: DatabaseSync): number
{
	const row = db.prepare("SELECT COUNT(*) AS n FROM plays").get();

	return Number(row?.n ?? 0);
}

/* drop everything and put the given plays in */
export function index_rebuild(
	db: DatabaseSync, entries: readonly t_index_entry[]): void
{
	db.exec("DROP TABLE IF EXISTS plays");
	index_create(db);
	db.exec("BEGIN");
	for (const entry of entries)
		index_add(db, entry);
	db.exec("COMMIT");
}

export function index_add(db: DatabaseSync, entry: t_index_entry): void
{
	const { file, played_at, record } = entry;
	const lane = record.lane == null ? null : JSON.stringify(record.lane);
	const sql = "INSERT OR REPLACE INTO plays"
		+ "(file, trackid, played_at, summary, lane) VALUES(?,?,?,?,?)";

	db.prepare(sql).run(file, record.summary.trackid, played_at,
		JSON.stringify(record.summary), lane);
}

function index_parse<T>(text: unknown): T | null
{
	if (typeof text !== "string")
		return null;
	try
	{
		return JSON.parse(text) as T;
	}
	catch
	{
		return null;
	}
}

/* B3, B4: how often, and the summary and lane of the latest play */
export function index_track(db: DatabaseSync, id: string): t_track_reply
{
	const counted = db.prepare(
		"SELECT COUNT(*) AS n FROM plays WHERE trackid = ?").get(id);
	const last = db.prepare(
		`SELECT summary, lane FROM plays WHERE trackid = ? ${ORDER_DESC} `
		+ "LIMIT 1").get(id);

	return {
		plays: Number(counted?.n ?? 0),
		last: index_parse<t_track_summary>(last?.summary),
		lane: index_parse<t_lane_json>(last?.lane),
	};
}

/* the tap a play was measured on; a play that does not say was the default */
function index_tap_of(summary: Record<string, unknown>): string
{
	return typeof summary.tap === "string" ? summary.tap : "track";
}

/* B5, B9: per field the sorted finite values of each track's latest play;
 * with a tap, only plays measured on it count */
export function index_library(
	db: DatabaseSync, tap?: string): t_library_reply
{
	const fields: Record<string, number[]> = {};
	const latest = new Map<string, Record<string, unknown>>();
	let n = 0;

	for (const name of LIBRARY_FIELDS)
		fields[name] = [];
	/* 1. oldest first, so a later play of a track replaces an earlier one */
	for (const row of db.prepare(
		`SELECT trackid, summary FROM plays ${ORDER_ASC}`).all())
	{
		const summary = index_parse<Record<string, unknown>>(row.summary);

		if (summary && (tap === undefined || index_tap_of(summary) === tap))
			latest.set(String(row.trackid), summary);
	}
	/* 2. collect the finite numbers of those latest plays */
	for (const summary of latest.values())
	{
		n++;
		for (const name of LIBRARY_FIELDS)
		{
			const v = summary[name];

			if (typeof v === "number" && Number.isFinite(v))
				fields[name].push(v);
		}
	}
	for (const name of LIBRARY_FIELDS)
		fields[name].sort((a, b) => a - b);
	return tap === undefined ? { n, fields } : { n, fields, tap };
}
