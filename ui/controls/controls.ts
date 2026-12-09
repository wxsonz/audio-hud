// Key dispatch: every key, and so every menu item, becomes a request to the
// owner of the state.
import { lib_clamp } from "../../lib/index.ts";
import { view_max_depth } from "../view/index.ts";
import {
	controls_diagnostics, controls_help_html, controls_track_card, HINT_TEXT,
} from "./controls_help.ts";
import { menu_close, menu_install } from "./controls_menu.ts";
import
{
	picker_install, picker_key, picker_open, src_key, src_open,
} from "./controls_picker.ts";
import type
{
	t_controls, t_controls_deps, t_controls_state, t_diag_input,
} from "./controls_types.ts";

/* the first-run tip stays this long (ms) */
const HINT_MS = 6000;

/* a key action of the main mode; `k` is the key that ran it */
type t_key_fn =
	(deps: t_controls_deps, st: t_controls_state, k: string) => void;

/* a short tip at the top middle, gone after `ms` */
function tip_flash(deps: t_controls_deps, text: string, ms: number): void
{
	deps.hover.show(text, deps.viewport().w / 2, 40);
	deps.later(ms, () => deps.hover.hide());
}

/* copy text, then a short tip at the top says whether the clipboard took it */
function copy_tip(deps: t_controls_deps, text: string, done: string): void
{
	const at = deps.viewport().w / 2;

	deps.copy_text(text).then(
		() => deps.hover.show(done, at, 40),
		() => deps.hover.show("clipboard blocked", at, 40));
	deps.later(1500, () => deps.hover.hide());
}

/* a layout edit made with a key: say what changed, show the grid a moment */
function layout_tip(deps: t_controls_deps, text: string): void
{
	tip_flash(deps, text, 1200);
	deps.layout.flash_grid();
}

/* the title of a module, by id */
function title_of(deps: t_controls_deps, id: string): string
{
	return deps.layout.def(id)?.title ?? id;
}

/* how big slot i is now: grid units on a board, else its size factor */
function size_text(deps: t_controls_deps, i: number): string
{
	const sl = deps.layout.slots()[i];

	if (!sl)
		return "";
	const c = deps.layout.cells()[sl.id];

	if (deps.layout.grid_on() && c)
		return `${title_of(deps, sl.id)} · ${c.w} × ${c.h} of 24`;
	return `${title_of(deps, sl.id)} · size ×${+sl.w.toFixed(2)}`;
}

/* the index in slots() of the focused module, -1 when none */
function focused_slot(deps: t_controls_deps): number
{
	const id = deps.layout.shown_ids()[deps.view.focus()];

	if (!id)
		return -1;
	return deps.layout.slots().findIndex((x) => x.id === id);
}

/* the focus after an edit that may have hidden modules */
function focus_keep(deps: t_controls_deps): void
{
	const last = deps.layout.shown_ids().length - 1;

	deps.view.set_focus(Math.min(deps.view.focus(), last));
}

/* ---------- view keys ---------- */

function key_help(deps: t_controls_deps): void
{
	deps.view.toggle_help();
	deps.dom.help.classList.toggle("on", deps.view.help_on());
}

function key_escape(deps: t_controls_deps): void
{
	deps.view.reset_depths();
	deps.view.set_focus(-1);
	deps.view.close_help();
	deps.dom.help.classList.remove("on");
	deps.apply_view();
}

/* nerd: visuals, numbers, numbers + visuals; the worker hears on any */
function key_nerd(deps: t_controls_deps): void
{
	deps.view.next_nerd_level();
	const on = deps.view.nerd_level() > 0;

	deps.post_worker({ t: "heard", on });
	if (!on)
		deps.clear_ee();
	focus_keep(deps);
	deps.apply_view();
}

/* h and l move the focus around the shown modules */
function key_focus(
	deps: t_controls_deps, _st: t_controls_state, k: string): void
{
	const n = deps.layout.shown_ids().length;
	const focus = deps.view.focus();
	const forward = k === "l";
	let next = 0;

	if (focus < 0)
		next = forward ? 0 : n - 1;
	else
		next = (focus + (forward ? 1 : n - 1)) % n;
	deps.view.set_focus(next);
	deps.apply_view();
}

/* j and k: deeper or shallower; the spectrogram is glance or wide only */
function key_depth(
	deps: t_controls_deps, _st: t_controls_state, k: string): void
{
	/* 1. the focused module, if any */
	const focus = deps.view.focus();
	const id = deps.layout.shown_ids()[focus];

	if (focus < 0 || !id)
		return;
	/* 2. one step, the spectrogram skipping the numbers depth */
	const down = k === "j";
	const step = down ? 1 : -1;
	let d = lib_clamp(deps.view.depth(id) + step, 0, view_max_depth(id));

	if (id === "spec" && d === 1)
		d = down ? 2 : 0;
	deps.view.set_depth(id, d);
	deps.apply_view();
}

/* ---------- layout keys ---------- */

function key_switch(
	deps: t_controls_deps, st: t_controls_state, k: string): void
{
	const i = Number(k) - 1;

	/* 1. switch, with no module focused */
	deps.view.set_focus(-1);
	deps.layout.switch_to(i);
	deps.apply_view();
	/* 2. say which layout it is */
	deps.hover.show(
		`layout ${k}: ${deps.layout.names()[i]}`, deps.viewport().w / 2, 40);
	/* the tip must not hide a picker's own tip */
	deps.later(1200, () =>
	{
		if (!st.pick)
			deps.hover.hide();
	});
}

/* H and L move the focused module left or right (up or down, vertical) */
function key_move(
	deps: t_controls_deps, _st: t_controls_state, k: string): void
{
	const dir = k === "L" ? 1 : -1;
	const id = deps.layout.shown_ids()[deps.view.focus()];
	const before = deps.view.focus();

	deps.view.set_focus(deps.layout.move_focused(before, dir));
	deps.apply_view();
	if (id && deps.view.focus() !== before)
		layout_tip(deps, `moved ${title_of(deps, id)}`);
}

function key_swap(deps: t_controls_deps, st: t_controls_state): void
{
	const i = focused_slot(deps);

	picker_open(deps, st, "swap", Math.max(0, i));
}

function key_add(deps: t_controls_deps, st: t_controls_state): void
{
	const i = focused_slot(deps);

	picker_open(deps, st, "add", i >= 0 ? i : deps.layout.slots().length - 1);
}

function key_remove(deps: t_controls_deps): void
{
	const i = focused_slot(deps);

	if (deps.view.focus() < 0 || i < 0 || deps.layout.slots().length <= 1)
		return;
	const id = deps.layout.slots()[i].id;

	deps.layout.remove_at(i);
	focus_keep(deps);
	deps.apply_view();
	layout_tip(deps, `removed ${title_of(deps, id)}`);
}

/* < and > scale the focused module's size by 1.2: its width, or its height
	when the layout is vertical */
function key_width(
	deps: t_controls_deps, _st: t_controls_state, k: string): void
{
	const i = focused_slot(deps);

	if (deps.view.focus() < 0 || i < 0)
		return;
	deps.layout.scale_width(i, k === ">" ? 1.2 : 1 / 1.2);
	deps.apply_view();
	layout_tip(deps, size_text(deps, i));
}

/* o: this module shows only in nerd mode (or always) */
function key_nerd_only(deps: t_controls_deps): void
{
	const i = focused_slot(deps);

	if (deps.view.focus() < 0 || i < 0)
		return;
	deps.layout.toggle_nerd_only(i);
	const sl = deps.layout.slots()[i];

	if (deps.view.nerd_level() === 0)
		deps.view.set_focus(-1);
	deps.apply_view();
	tip_flash(deps, `${title_of(deps, sl.id)}: ${
		sl.nerd ? "nerd mode only" : "always shown"}`, 1200);
}

/* v: the current layout's direction: auto, side by side, top to bottom */
function key_stack(deps: t_controls_deps): void
{
	deps.layout.cycle_stack();
	deps.apply_view();
	const now = deps.layout.vertical() ? "top to bottom" : "side by side";
	const word = deps.layout.stack() === "auto" ? `auto (${now} now)` : now;

	layout_tip(deps, `direction: ${word}`);
}

/* g: the current layout's lines, 1 2 3 4 1 (rows, or columns vertical) */
function key_lines(deps: t_controls_deps): void
{
	const was_board = deps.layout.grid_on();

	deps.layout.cycle_lines();
	deps.apply_view();
	const n = deps.layout.lines();
	const unit = deps.layout.vertical() ? "column" : "row";

	layout_tip(deps, `${n} ${unit}${n > 1 ? "s" : ""}${
		was_board ? " · auto-arranged" : ""}`);
}

function key_reset_layout(deps: t_controls_deps): void
{
	deps.view.set_focus(-1);
	deps.layout.reset_current();
	deps.apply_view();
	layout_tip(deps, `layout reset: ${
		deps.layout.names()[deps.layout.cur()]}`);
}

/* ---------- audio keys ---------- */

function key_copy_card(deps: t_controls_deps): void
{
	const stats = deps.feed.stats();

	if (!stats)
		return;
	/* 1. the card, as one line */
	const now = deps.player.now();
	const card = controls_track_card({
		title: now.title ?? "?",
		artist: now.artist ?? "?",
		stats,
		tap: deps.player.tap(),
		gain_db: deps.player.gain_db(),
		psr_mean: deps.library.mean("PSR"),
	});
	/* 2. to the clipboard, and say whether it worked */
	copy_tip(deps, card, "copied track card");
}

/* the facts of a bug report: the page, the window, the tap, the stream, the
	player's state (not its title), the nerd level, the layout, the errors */
function diag_input(deps: t_controls_deps): t_diag_input
{
	/* 1. the page's facts and the viewport */
	const page = deps.page();
	const v = deps.viewport();

	/* 2. the stream, the player's state and the layout, as they are now */
	const st = deps.feed.stream_status();
	const now = deps.player.now();
	const lay = deps.layout;

	return {
		href: page.href, user_agent: page.user_agent,
		viewport: `${v.w} × ${v.h}`,
		tap: deps.player.tap(), sink: st.sink, sink_desc: st.desc,
		stream: st.track, player: now.player ?? "none",
		player_status: now.status ?? "none",
		nerd: deps.view.nerd_level(), layout: lay.names()[lay.cur()] ?? "",
		hand: lay.grid_on(), errors: page.errors,
	};
}

/* D: the diagnostics block, to the clipboard */
function key_diagnostics(deps: t_controls_deps): void
{
	copy_tip(deps, controls_diagnostics(diag_input(deps)),
		"copied diagnostics");
}

/* the first run only: the tip for six seconds, then never again */
function controls_hint(deps: t_controls_deps): void
{
	if (deps.view.hint_seen())
		return;
	deps.view.mark_hint_seen();
	deps.hover.show(HINT_TEXT, deps.viewport().w / 2, 40);
	deps.later(HINT_MS, () => deps.hover.hide());
}

/* , and . move the beat offset by 5 ms */
function key_offset(
	deps: t_controls_deps, _st: t_controls_state, k: string): void
{
	deps.view.shift_offset_ms(k === "." ? 5 : -5);
	deps.set_offset_ms(deps.view.offset_ms());
}

/* a: the tap before or after Easy Effects; an app source is always before */
function key_tap(deps: t_controls_deps): void
{
	if (deps.player.sources().mode !== "all")
	{
		tip_flash(
			deps, "an app source is always before Easy Effects"
			+ " · f to change sources", 1500);
		return;
	}
	deps.nowplaying.set_tap(deps.player.tap() === "track" ? "heard" : "track");
}

function key_palette(deps: t_controls_deps): void
{
	deps.next_palette();
	deps.redraw_spectrogram();
}

function key_tilt(deps: t_controls_deps): void
{
	deps.view.toggle_tilt();
	deps.redraw_spectrogram();
}

/* ] and [ raise or lower the spectrogram gain by 6 dB */
function key_gain(
	deps: t_controls_deps, _st: t_controls_state, k: string): void
{
	deps.view.add_spec_gain_db(k === "]" ? 6 : -6);
	deps.redraw_spectrogram();
}

function key_reset_stats(deps: t_controls_deps): void
{
	deps.post_worker({ t: "reset" });
	deps.reset_means();
}

function key_pause(deps: t_controls_deps): void
{
	deps.view.set_paused(!deps.view.paused());
	deps.post_worker({ t: "pause", on: deps.view.paused() });
}

/* the keys of the main mode (a Map: a key name is never a method name) */
const KEYS = new Map<string, t_key_fn>([
	["?", key_help], ["Escape", key_escape], ["n", key_nerd],
	["1", key_switch], ["2", key_switch], ["3", key_switch], ["4", key_switch],
	["h", key_focus], ["l", key_focus], ["H", key_move], ["L", key_move],
	["j", key_depth], ["k", key_depth],
	["s", key_swap], ["+", key_add], ["=", key_add], ["x", key_remove],
	["<", key_width], [">", key_width], ["o", key_nerd_only],
	["v", key_stack], ["g", key_lines],
	["R", key_reset_layout], ["c", key_copy_card],
	[",", key_offset], [".", key_offset], ["a", key_tap],
	["p", key_palette], ["t", key_tilt], ["]", key_gain], ["[", key_gain],
	["r", key_reset_stats], [" ", key_pause], ["D", key_diagnostics],
]);

/* run one key; true when the browser must not act on it (space, pickers) */
function controls_key(
	deps: t_controls_deps, st: t_controls_state, k: string): boolean
{
	/* 1. an open menu closes first; Escape only closes it */
	if (st.ctx_open)
	{
		menu_close(deps, st);
		if (k === "Escape")
			return true;
	}
	/* 2. an open picker takes every key */
	if (st.spick)
	{
		src_key(deps, st, k);
		return true;
	}
	if (k === "f")
	{
		src_open(deps, st);
		return false;
	}
	if (st.pick)
	{
		picker_key(deps, st, k);
		return true;
	}
	/* 3. a key of the main mode; only space keeps the browser away */
	KEYS.get(k)?.(deps, st, k);
	return k === " ";
}

export function controls_create(deps: t_controls_deps): t_controls
{
	/* 1. nothing is open; the help text is written once */
	const st: t_controls_state =
	{
		pick: null,
		spick: null,
		ctx_open: false,
		ctx_items: [],
	};
	const key = (k: string): boolean => controls_key(deps, st, k);

	deps.dom.help.innerHTML = controls_help_html();
	/* 2. the keys, and the listeners that turn the mouse into keys */
	return {
		key,
		install: (win) =>
		{
			win.addEventListener("keydown", (e: KeyboardEvent) =>
			{
				if (e.ctrlKey || e.altKey || e.metaKey)
					return;
				if (key(e.key))
					e.preventDefault();
			});
			menu_install(deps, st, key, win);
			picker_install(deps, st, win);
			controls_hint(deps);
		},
	};
}
