// The play files (the truth): names, atomic writes, reading them back, and
// the one-time import of a legacy tracks.db. Only this folder writes plays/.
import {
	existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync,
	writeFileSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { t_play_record } from "../../shared/index.ts";

export const TRACKLOG_PLAYS_DIR = "plays";
export const TRACKLOG_LEGACY_DB = "tracks.db";

const JSON_SUFFIX = ".json";
const TEMP_SUFFIX = ".tmp";

/* one play file as read back: its name, its record, its play time */
export type t_play_file =
{
	file: string;
	record: t_play_record;
	played_at: number;
};

export type t_read_result =
{
	plays: t_play_file[];
	skipped: number;
};

/* ms since the epoch of a play: the summary's, else the given fallback */
export function tracklog_play_time(
	record: t_play_record, fallback: number): number
{
	const at = Number(record.summary.played_at);

	if (record.summary.played_at == null || !Number.isFinite(at))
		return fallback;
	return at;
}

export function tracklog_safe_id(trackid: string): string
{
	return trackid.replace(/[^A-Za-z0-9._-]/g, "_");
}

export function files_name(played_at: number, trackid: string): string
{
	return `${played_at}-${tracklog_safe_id(trackid)}${JSON_SUFFIX}`;
}

/* `<played_at>-<safe trackid>.json`; a summary without a time reads as 0 */
export function tracklog_file_name(record: t_play_record): string
{
	return files_name(tracklog_play_time(record, 0), record.summary.trackid);
}

/* the first name not taken yet: name, then stem-2.json, stem-3.json */
function files_free_name(plays_dir: string, name: string): string
{
	const stem = name.slice(0, -JSON_SUFFIX.length);
	let free = name;
	let n = 1;

	while (existsSync(`${plays_dir}/${free}`))
	{
		n++;
		free = `${stem}-${n}${JSON_SUFFIX}`;
	}
	return free;
}

/* write to a temp name in plays/, then rename (TS-9); returns the file name */
export function files_write(
	plays_dir: string, name: string, record: t_play_record): string
{
	const free = files_free_name(plays_dir, name);
	const temp = `${plays_dir}/.${free}${TEMP_SUFFIX}`;

	writeFileSync(temp, JSON.stringify(record));
	renameSync(temp, `${plays_dir}/${free}`);
	return free;
}

export function files_list(plays_dir: string): string[]
{
	const names = readdirSync(plays_dir);

	return names.filter((n) => n.endsWith(JSON_SUFFIX)).sort();
}

/* the newest modification time (ms) of the play files, 0 when none */
export function files_newest_mtime(plays_dir: string): number
{
	let newest = 0;

	for (const name of files_list(plays_dir))
		newest = Math.max(newest, statSync(`${plays_dir}/${name}`).mtimeMs);
	return newest;
}

/* the check at the edge: a play file must hold a summary with a trackid */
function files_parse(text: string): t_play_record | null
{
	let data: unknown;

	/* 1. it must be JSON */
	try
	{
		data = JSON.parse(text);
	}
	catch
	{
		return null;
	}
	/* 2. with a summary object that has a trackid */
	const rec = data as { summary?: { trackid?: unknown }; lane?: unknown };
	const summary = rec?.summary;

	if (!summary || typeof summary !== "object")
		return null;
	if (typeof summary.trackid !== "string")
		return null;
	/* 3. the lane is optional */
	const lane = rec.lane ?? null;

	return { summary: summary as t_play_record["summary"],
		lane: lane as t_play_record["lane"] };
}

/* the time of a file whose summary has none: the number before the trackid */
function files_name_time(name: string): number
{
	const at = /^(-?\d+(?:\.\d+)?)-/.exec(name);

	return at ? Number(at[1]) : 0;
}

/* read every play file; a broken one is skipped and counted (B8) */
export function files_read_all(plays_dir: string): t_read_result
{
	const plays: t_play_file[] = [];
	let skipped = 0;

	for (const file of files_list(plays_dir))
	{
		let text = "";

		/* 1. read and check one file */
		try
		{
			text = readFileSync(`${plays_dir}/${file}`, "utf8");
		}
		catch
		{
			skipped++;
			continue;
		}
		const record = files_parse(text);

		if (!record)
		{
			skipped++;
			continue;
		}
		/* 2. its play time: the summary's, else the one in its name */
		const played_at = tracklog_play_time(record, files_name_time(file));

		plays.push({ file, record, played_at });
	}
	return { plays, skipped };
}

/* what one legacy row becomes: its summary, with the row's columns filling
	what the summary lacks */
function files_legacy_record(row: Record<string, unknown>): t_play_record
{
	let parsed: unknown = null;
	let lane: unknown = null;

	/* 1. the old text columns */
	try
	{
		parsed = JSON.parse(String(row.summary));
		lane = row.lane == null ? null : JSON.parse(String(row.lane));
	}
	catch
	{
		/* keep what parsed; the columns below fill the rest */
	}
	/* 2. fill the trackid from its column when the summary lacks it */
	const base = parsed && typeof parsed === "object" ? parsed : {};
	const summary = { ...base } as t_play_record["summary"];

	if (typeof summary.trackid !== "string")
		summary.trackid = String(row.trackid ?? "");
	return { summary, lane: lane as t_play_record["lane"] };
}

/* once, when plays/ is empty and tracks.db exists: one file per row. The
	old database is opened read-only and never written (decision 005). */
export function files_import_legacy(
	data_dir: string, plays_dir: string): number
{
	const legacy = `${data_dir}/${TRACKLOG_LEGACY_DB}`;
	let count = 0;

	/* 1. only when there is an old database and no play files yet */
	if (!existsSync(legacy) || files_list(plays_dir).length > 0)
		return 0;
	/* 2. one file per row, oldest first, so equal times keep their order */
	const db = new DatabaseSync(legacy, { readOnly: true });

	try
	{
		const rows = db.prepare("SELECT * FROM tracks ORDER BY id").all();

		for (const row of rows)
		{
			const record = files_legacy_record(row);
			const at = Number(row.played_at);
			const stamped = Number.isFinite(at) ? at : 0;
			const name = files_name(stamped, record.summary.trackid);

			files_write(plays_dir, name, record);
			count++;
		}
	}
	catch
	{
		/* no tracks table: nothing to import */
	}
	/* 3. leave the old database as it was */
	db.close();
	return count;
}

export function files_make_dir(plays_dir: string): void
{
	mkdirSync(plays_dir, { recursive: true });
}
