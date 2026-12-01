// ui/layout: the modules, the four layouts, their edits and their file.
// Moved from hud.ts lines 1562-1672, 1754-1772 (moveSlot only). Contract:
// CONTRACT.md.
import type
{
	t_layout, t_layout_file, t_slot, t_sources,
} from "../../shared/index.ts";
import type
{
	t_player_view, t_view_view,
} from "../../shared/ui_context.ts";
import type { t_dom } from "../page/index.ts";

export type t_mod_def =
{
	id: string;
	title: string;
	desc: string;
	el: HTMLElement;
	square?: boolean;
};

export type t_layout_deps =
{
	dom: t_dom;
	view: t_view_view;
	player: t_player_view;
	fetch_json: (url: string) => Promise<unknown>;
	put_json: (url: string, body: unknown) => Promise<void>;
	get_sources: () => t_sources;
	queue_layout: () => void;
	on_change: () => void;
};

export type t_layout_ui =
{
	shown_ids: () => string[];
	slots: () => t_slot[];
	cur: () => number;
	names: () => string[];
	defs: () => t_mod_def[];
	def: (id: string) => t_mod_def | undefined;
	apply: () => void;
	load: () => Promise<t_layout_file | null>;
	save: () => void;
	switch_to: (i: number) => void;
	move_focused: (focus: number, dir: number) => number;
	move_slot: (id: string, target: string, after: boolean) => void;
	choose: (mode: "swap" | "add", at: number, id: string) => void;
	remove_at: (i: number) => void;
	scale_width: (i: number, factor: number) => void;
	toggle_nerd_only: (i: number) => void;
	reset_current: () => void;
};

export function layout_create(deps: t_layout_deps): t_layout_ui
{
	throw new Error("not built yet");
}

export function layout_defaults(): t_layout[]
{
	throw new Error("not built yet");
}

export function layout_make_slots(ids: string, nerd_ids?: string): t_slot[]
{
	throw new Error("not built yet");
}

export function layout_sanitize(raw: unknown, i: number): t_layout
{
	throw new Error("not built yet");
}
