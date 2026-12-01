// ui/schedule: which canvas redraws when; frames only while something
// changes.
// Moved from hud.ts lines 226-233, 1986-2041. Contract: CONTRACT.md.
import type { t_drawer } from "../../shared/index.ts";

export type t_schedule_deps =
{
	drawers: t_drawer[];
	/* module ids on screen now (the layout's shown ids) */
	shown: () => string[];
	/* ids that move between data updates (beat grid, bar, live chord, lane) */
	clocks: () => string[];
	/* ease the display copies; returns the ids that are still moving */
	glide: (dt_s: number) => string[];
	/* true when the spectrogram has new columns waiting */
	spec_pending: () => boolean;
	request_frame: (fn: (ts_ms: number) => void) => number;
	cancel_frame: (handle: number) => void;
	now_ms: () => number;
	visible: () => boolean;
	/* called once per frame that drew something, with the frame time */
	on_frame: (drew: boolean, ts_ms: number) => void;
};

export type t_schedule =
{
	mark: (ids: string[]) => void;
	mark_all: () => void;
	set_on_screen: (on: boolean) => void;
	note_visible: () => void;
	pending: () => boolean;
};

export function schedule_create(deps: t_schedule_deps): t_schedule
{
	throw new Error("not built yet");
}
