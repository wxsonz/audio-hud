// ui/controls: keys, menus and pickers turned into requests to the owners.
// Moved from hud.ts lines 1673-1752, 1754-1810, 1812-1967. Contract:
// CONTRACT.md.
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
	reset_means: () => void;
	post_worker: (msg: t_to_worker) => void;
	apply_view: () => void;
	copy_text: (text: string) => Promise<void>;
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

export function controls_create(deps: t_controls_deps): t_controls
{
	throw new Error("not built yet");
}

export function controls_help_html(): string
{
	throw new Error("not built yet");
}

export function controls_track_card(input: t_card_input): string
{
	throw new Error("not built yet");
}
