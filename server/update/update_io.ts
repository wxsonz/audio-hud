// server/update/update_io: the edge of the update check: package.json, the
// file that remembers the last attempt, and the one GitHub request. Only this
// file touches the disk and the network; update.ts stays pure.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { UPDATE_API, update_tag_of } from "./update.ts";
import type { t_update_store } from "./update.ts";

/* the GitHub request gives up after this long */
const FETCH_TIMEOUT_MS = 5000;

/* the version in package.json; 0.0.0 when it cannot be read */
export function update_read_version(repo_dir: string): string
{
	try
	{
		const pkg: unknown = JSON.parse(
			readFileSync(join(repo_dir, "package.json"), "utf8"));
		const v = typeof pkg === "object" && pkg !== null
			? (pkg as { version?: unknown }).version : undefined;

		return typeof v === "string" ? v : "0.0.0";
	}
	catch
	{
		return "0.0.0";
	}
}

/* <data_dir>/update.json = {checked_ms}; written atomically, a failure only
 * means the next attempt happens again */
export function update_file_store(data_dir: string): t_update_store
{
	/* 1. the file's place, then the read and the write, each guarded */
	const file = join(data_dir, "update.json");
	const last_ms = (): number | null =>
	{
		try
		{
			const v: unknown = JSON.parse(readFileSync(file, "utf8"));
			const ms = typeof v === "object" && v !== null
				? (v as { checked_ms?: unknown }).checked_ms : undefined;

			return typeof ms === "number" && Number.isFinite(ms) ? ms : null;
		}
		catch
		{
			return null;
		}
	};
	const save = (ms: number): void =>
	{
		try
		{
			mkdirSync(data_dir, { recursive: true });
			const text = JSON.stringify({ checked_ms: ms });

			writeFileSync(`${file}.tmp`, text);
			renameSync(`${file}.tmp`, file);
		}
		catch
		{
			/* a read-only data dir: the attempt is kept in memory only */
		}
	};

	/* 2. the store */
	return { last_ms, save };
}

/* the latest release's tag_name from GitHub; null on any failure */
export async function update_fetch_tag(): Promise<string | null>
{
	/* 1. one request: only a user agent name and the accept header */
	try
	{
		const res = await fetch(UPDATE_API, {
			headers: {
				"user-agent": "audio-hud",
				accept: "application/vnd.github+json",
			},
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});

		/* 2. the tag of an answer that is ok; anything else is null */
		if (!res.ok)
			return null;
		return update_tag_of(await res.text());
	}
	catch
	{
		return null;
	}
}
