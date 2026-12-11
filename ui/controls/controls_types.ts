// The shapes ui/controls shares between its files: deps, state, menu items.
// The state is only what is open (a picker, the menu): nothing else.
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
	/* ui/theme: even contrast or the palette as the theme has it */
	even_contrast: () => boolean;
	set_even_contrast: (on: boolean) => void;
	reset_means: () => void;
	post_worker: (msg: t_to_worker) => void;
	apply_view: () => void;
	copy_text: (text: string) => Promise<void>;
	/* ui/feed: forget the Easy Effects curve (nerd mode went off) */
	clear_ee: () => void;
	/* the update check: its setting now, and the request to change it (the
		page stores it and tells the server) */
	update_on: () => boolean;
	set_update_check: (on: boolean) => void;
	/* the smoothing of tone and balance, by its TONE_SMOOTH name: the page
		saves it and tells the feed and the worker */
	set_tone_smooth: (name: string) => void;
	/* the spectrogram's bands aligned in time: the page saves it and tells
		the worker */
	set_spec_align: (on: boolean) => void;
	/* the window's place, the places known, and the requests to open this
		window in another place or a new copy of this one (ui/main) */
	place: () => string;
	places: () => string[];
	go_place: (name: string) => void;
	new_place: () => void;
	/* the window's inner size, read at each placement */
	viewport: () => { w: number; h: number };
	/* run `fn` once after `ms` (the page's one timer for short tips) */
	later: (ms: number, fn: () => void) => void;
	/* the page's own facts for copy diagnostics (the errors are collected by
		ui/main, the last five) */
	page: () => t_diag_page;
};

/* what the page says about itself, for copy diagnostics */
export type t_diag_page =
{
	href: string;
	user_agent: string;
	errors: string[];
};

/* the facts one diagnostics block states: plain text, never a track title
	or artist */
export type t_diag_input =
{
	href: string;
	user_agent: string;
	viewport: string;
	tap: string;
	sink: string;
	sink_desc: string;
	stream: string;
	player: string;
	player_status: string;
	nerd: number;
	layout: string;
	hand: boolean;
	errors: string[];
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
};

/* runs one key action: the menu items use it (returns the key's answer) */
export type t_run_key = (k: string) => boolean;
