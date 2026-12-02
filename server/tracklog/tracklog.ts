// The play log: open (import, index), append, answers, and the three routes.
import { existsSync, statSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { http_json } from "../http/index.ts";
import type { t_reply, t_route_entry } from "../http/index.ts";
import type
{
	t_library_reply, t_play_record, t_track_reply,
} from "../../shared/index.ts";
import
{
	files_import_legacy, files_make_dir, files_name, files_newest_mtime,
	files_read_all, files_write, tracklog_play_time,
	TRACKLOG_PLAYS_DIR,
} from "./tracklog_files.ts";
import
{
	index_add, index_count, index_library, index_open, index_rebuild,
	index_track,
} from "./tracklog_index.ts";

export type t_tracklog =
{
	append: (record: t_play_record) => boolean;
	track: (id: string) => t_track_reply;
	/* with a tap, only the plays measured on it */
	library: (tap?: string) => t_library_reply;
	reindex: () => number;
};

const INDEX_FILE = "index.sqlite";

/* the index is stale when it is missing, older than the newest play file,
	or does not hold as many plays as there are good files */
function log_is_stale(
	index_path: string, db: DatabaseSync, plays_dir: string): boolean
{
	const newest = files_newest_mtime(plays_dir);

	if (statSync(index_path).mtimeMs < newest)
		return true;
	return index_count(db) !== files_read_all(plays_dir).plays.length;
}

/* creates plays/, imports a legacy tracks.db once, opens or rebuilds the
	index; `now` stamps a play whose summary has no played_at, `warn`
	hears how many play files were unreadable (B8) */
export function tracklog_open(
	data_dir: string, now: () => number = Date.now,
	warn: (msg: string) => void = () => undefined): t_tracklog
{
	const plays_dir = `${data_dir}/${TRACKLOG_PLAYS_DIR}`;
	const index_path = `${data_dir}/${INDEX_FILE}`;
	const fresh = !existsSync(index_path);

	/* 1. the truth: the folder, and the old rows as files (once) */
	files_make_dir(plays_dir);
	files_import_legacy(data_dir, plays_dir);
	/* 2. the index, rebuilt when missing or behind the files */
	const db = index_open(index_path);
	const reindex = (): number =>
	{
		const { plays, skipped } = files_read_all(plays_dir);

		index_rebuild(db, plays);
		if (skipped > 0)
			warn(`audio-hud: ${skipped} unreadable play files`);
		return plays.length;
	};

	if (fresh || log_is_stale(index_path, db, plays_dir))
		reindex();
	/* 3. the answers */
	const append = (record: t_play_record): boolean =>
	{
		const played_at = tracklog_play_time(record, now());
		const name = files_name(played_at, record.summary.trackid);

		try
		{
			const file = files_write(plays_dir, name, record);

			index_add(db, { file, played_at, record });
		}
		catch
		{
			return false;
		}
		return true;
	};

	return {
		append,
		track: (id) => index_track(db, id),
		library: (tap) => index_library(db, tap),
		reindex,
	};
}

function route_parse(text: string): { summary?: unknown; lane?: unknown }
{
	try
	{
		return JSON.parse(text) ?? {};
	}
	catch
	{
		return {};
	}
}

/* B2: the edge check; a body without a summary with a trackid is a 400 */
async function route_log(
	log: t_tracklog, body: () => Promise<string>): Promise<t_reply>
{
	/* 1. the body must hold a summary with a string trackid */
	const parsed = route_parse(await body());
	const summary = parsed.summary as { trackid?: unknown } | undefined;

	if (!summary || typeof summary !== "object")
		return http_json(400, { ok: false });
	if (typeof summary.trackid !== "string")
		return http_json(400, { ok: false });
	/* 2. write it */
	const record = {
		summary: summary as t_play_record["summary"],
		lane: (parsed.lane ?? null) as t_play_record["lane"],
	};

	if (!log.append(record))
		return http_json(500, { ok: false });
	return http_json(200, { ok: true });
}

export function tracklog_routes(log: t_tracklog): t_route_entry[]
{
	return [
		{ method: "POST", path: "/log",
			handler: (req) => route_log(log, req.body) },
		{ method: "GET", path: "/track",
			handler: (req) => http_json(200,
				log.track(req.query.get("id") ?? "")) },
		{ method: "GET", path: "/library",
			handler: (req) => http_json(200,
				log.library(req.query.get("tap") ?? undefined)) },
	];
}

