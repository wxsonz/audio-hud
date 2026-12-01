// server/tracklog: finished plays as files (truth) plus a SQLite index
// (rebuildable).
// Moved from server.ts lines 43-50, 502-522, 538-551. Contract: CONTRACT.md.
import type { t_route_entry } from "../http/index.ts";
import type
{
	t_library_reply, t_play_record, t_track_reply,
} from "../../shared/index.ts";

export type t_tracklog =
{
	append: (record: t_play_record) => boolean;
	track: (id: string) => t_track_reply;
	library: () => t_library_reply;
	reindex: () => number;
};

export function tracklog_open(data_dir: string): t_tracklog
{
	throw new Error("not built yet");
}

export function tracklog_routes(log: t_tracklog): t_route_entry[]
{
	throw new Error("not built yet");
}

export function tracklog_file_name(record: t_play_record): string
{
	throw new Error("not built yet");
}
