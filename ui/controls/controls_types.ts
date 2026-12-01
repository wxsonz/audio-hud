// The shapes ui/controls shares between its files: deps, state, menu items.
// The state is only what is open (a picker, the menu, a drag): nothing else.
import type { t_view } from "../view/index.ts";
import type { t_layout_ui } from "../layout/index.ts";
import type { t_nowplaying } from "../nowplaying/index.ts";
import type { t_hover } from "../hover/index.ts";
import type { t_dom } from "../page/index.ts";
import type
{
	t_feed_view, t_library_view, t_player_view,
} from "../../shared/ui_context.ts";
import type { t_stats, t_to_worker } from "../../shared/index.ts";

export type t_controls_deps =
{
	dom: t_dom;
	view: t_view;
	layout: t_layout_ui;
	nowplaying: t_nowplaying;
	hover: t_hover;
	feed: t_feed_view;
	library: t_library_view;
	player: t_player_view;
	/* the page's other owners, as plain requests */
	set_offset_ms: (ms: number) => void;
	redraw_spectrogram: () => void;
	next_palette: () => string;
	/* ui/theme: the palette in use, for the menu label */
	palette_name: () => string;
	reset_means: () => void;
	post_worker: (msg: t_to_worker) => void;
	apply_view: () => void;
	copy_text: (text: string) => Promise<void>;
	/* ui/feed: forget the Easy Effects curve (nerd mode went off) */
	clear_ee: () => void;
	/* the window's inner size, read at each placement */
	viewport: () => { w: number; h: number };
	/* run `fn` once after `ms` (the page's one timer for short tips) */
	later: (ms: number, fn: () => void) => void;
};

export type t_controls =
{
	key: (k: string) => boolean;
	install: (win: Window) => void;
};

export type t_card_input =
{
	title: string;
	artist: string;
	stats: t_stats;
	tap: string;
	gain_db: number;
	psr_mean: number;
};

/* the module picker: swap the slot `at`, or add after it; sel = grid cell */
export type t_pick = { mode: "swap" | "add"; at: number; sel: number };

/* one line of the right-click menu; `on` draws a filled or empty dot */
export type t_menu_item =
{
	label: string;
	key?: string;
	on?: boolean;
	act: () => void;
};

/* what is open right now */
export type t_controls_state =
{
	pick: t_pick | null;
	/* the source picker */
	spick: { sel: number } | null;
	ctx_open: boolean;
	ctx_items: t_menu_item[];
	/* id of the module being dragged, "" when none */
	drag_id: string;
};

/* runs one key action: the menu items use it (returns the key's answer) */
export type t_run_key = (k: string) => boolean;
