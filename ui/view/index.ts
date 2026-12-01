// ui/view: the user's view choices and their persistence.
// Moved from hud.ts lines 154-163 and the state writes inside doKey
// (1887-1963). Contract: CONTRACT.md.
import type { t_view_view } from "../../shared/ui_context.ts";
import type { t_store } from "../../lib/index.ts";

export type t_view = t_view_view &
{
	set_nerd_level: (n: number) => void;
	next_nerd_level: () => void;
	set_depth: (id: string, d: number) => void;
	reset_depths: () => void;
	set_paused: (on: boolean) => void;
	toggle_tilt: () => void;
	add_spec_gain_db: (d: number) => void;
	shift_offset_ms: (d: number) => void;
	set_fps: (n: number) => void;
	/* index into the shown modules, -1 = none */
	focus: () => number;
	set_focus: (i: number) => void;
	help_on: () => boolean;
	toggle_help: () => void;
	close_help: () => void;
};

export function view_create(store: t_store): t_view
{
	throw new Error("not built yet");
}

export function view_max_depth(id: string): number
{
	throw new Error("not built yet");
}
