// ui/feed: which canvases each worker message makes dirty (a table, FLOW-4).
// Moved from the mark(...) calls of hud.ts lines 236-252.
import type { t_from_worker } from "../../shared/index.ts";

/* cols, lane and status mark nothing: the spectrogram and the lane tiles
 * draw on their own clocks, and status only changes text */
const FEED_MARKS: Record<t_from_worker["t"], string[]> =
{
	cols: [],
	radar: ["radar", "stereo"],
	odf: ["rhythm"],
	stats: [
		"loud", "rhythm", "tone", "bal", "stereo", "harm", "func", "scale",
		"neck", "track",
	],
	lane: [],
	tempo: ["rhythm", "neck"],
	ee: ["chain"],
	status: [],
};

export function feed_marks(tag: t_from_worker["t"]): string[]
{
	return FEED_MARKS[tag];
}
