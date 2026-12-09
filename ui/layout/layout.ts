// ui/layout: the owner of the slots and the current layout index; puts the
// module elements in order and sizes them.
import type
{
	t_grid_cell, t_layout, t_layout_file, t_slot, t_sources,
} from "../../shared/index.ts";
import type
{
	t_player_view, t_view_view,
} from "../../shared/ui_context.ts";
import type { t_dom } from "../page/index.ts";
import
{
	edit_choose, edit_move_slot, edit_remove, edit_scale, edit_swap_visible,
	edit_toggle_nerd,
} from "./layout_edit.ts";
import
{
	FULL_W, GLANCE_W, LINES_MAX, MOD_META, MODULE_IDS, NERD_W,
	SQUARE_MAX_SHARE,
} from "./layout_defs.ts";
import type { t_arrange_op } from "./layout_board.ts";
import
{
	board_add, board_area, board_aspect, board_arrange, board_clear,
	board_freeze, board_on, board_remove, board_scale, board_shown,
	board_square_px, board_swap_visible,
} from "./layout_board.ts";
import { GRID } from "./layout_grid.ts";
import type { t_cells, t_side } from "./layout_grid.ts";
import { glide_measure, glide_play } from "./layout_glide.ts";
import type { t_layout_state } from "./layout_file.ts";
import
{
	layout_defaults, layout_read, layout_state_create,
} from "./layout_file.ts";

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
	/* an edit was made: the page re-applies the view (layout.apply) */
	on_change: () => void;
	/* one-shot timer for the debounced save (main passes setTimeout) */
	set_timer: (fn: () => void, ms: number) => number;
	clear_timer: (id: number) => void;
};

export type t_layout_ui =
{
	shown_ids: () => string[];
	slots: () => t_slot[];
	cur: () => number;
	names: () => string[];
	defs: () => t_mod_def[];
	def: (id: string) => t_mod_def | undefined;
	vertical: () => boolean;
	stack: () => t_stack;
	lines: () => number;
	apply: () => void;
	fit: () => void;
	load: () => Promise<t_layout_file | null>;
	save: () => void;
	switch_to: (i: number) => void;
	move_focused: (focus: number, dir: number) => number;
	move_slot: (id: string, target: string, after: boolean) => void;
	choose: (mode: "swap" | "add", at: number, id: string) => void;
	remove_at: (i: number) => void;
	scale_width: (i: number, factor: number) => void;
	toggle_nerd_only: (i: number) => void;
	cycle_stack: () => void;
	cycle_lines: () => void;
	reset_current: () => void;
	/* the board of a hand-arranged layout (decision 012) */
	grid_on: () => boolean;
	cells: () => t_cells;
	freeze: () => boolean;
	snapshot: () => t_layout;
	restore: (saved: t_layout) => void;
	arrange: (op: t_arrange_op) => boolean;
	hold: (id: string) => void;
	overlay: (on: boolean, ghost?: t_grid_cell | null) => void;
	flash_grid: () => void;
};

/* the direction setting of a layout: auto follows the shape of #main */
export type t_stack = "auto" | "side" | "vertical";

const SAVE_QUIET_MS = 300;
/* the grid shows this long after an edit made with a key */
const FLASH_MS = 900;

/* the element of a module: the spectrogram and radar wraps, or a tile */
function mod_element(dom: t_dom, id: string): HTMLElement
{
	if (id === "spec")
		return dom.spec_wrap;
	if (id === "radar")
		return dom.radar_wrap;
	return dom.tiles[id].sec;
}

function mod_defs(dom: t_dom): t_mod_def[]
{
	return MOD_META.map((meta) => ({ ...meta, el: mod_element(dom, meta.id) }));
}

/*
 * The side in css px of the square module, from the size of #main and the
 * lines in use: the cross size of one line (the height of a row side by
 * side, the width of a column when vertical), but never more than
 * SQUARE_MAX_SHARE of the line's length.
 */
export function layout_square_px(
	vertical: boolean, w: number, h: number, lines = 1): number
{
	if (vertical)
		return Math.round(Math.min(w / lines, h * SQUARE_MAX_SHARE));
	return Math.round(Math.min(h / lines, w * SQUARE_MAX_SHARE));
}

/*
 * Whether the modules stack top to bottom: the layout's own setting when it
 * has one, else (auto) when #main is taller than it is wide.
 */
export function layout_is_vertical(
	setting: boolean | undefined, w: number, h: number): boolean
{
	if (setting !== undefined)
		return setting;
	return h > w;
}

/*
 * How many of `n` shown modules each line gets, in order: as even as they
 * go, the first lines one more (7 in 3 lines: 3 2 2). Never an empty line:
 * fewer modules than lines use fewer lines; no module still uses one line.
 */
export function layout_line_sizes(n: number, lines: number): number[]
{
	const used = Math.max(1, Math.min(lines, n));
	const base = Math.floor(n / used);

	return Array.from({ length: used }, (_, i) =>
		base + (i < n % used ? 1 : 0));
}

/* the base weight table of the mode: glance, nerd or full */
function width_table(view: t_view_view): Record<string, number>
{
	if (view.nerd_level() === 2)
		return FULL_W;
	if (view.nerd_level() > 0)
		return NERD_W;
	return GLANCE_W;
}

export function layout_create(deps: t_layout_deps): t_layout_ui
{
	/* 1. the state, the modules and the save timer */
	const state: t_layout_state = layout_state_create();
	const defs = mod_defs(deps.dom);
	let timer: number | null = null;
	let flash: number | null = null;
	/* the module the pointer carries: it follows the pointer, not the glide */
	let held = "";

	const slots = (): t_slot[] => state.layouts[state.cur].slots;
	const vertical = (): boolean => layout_is_vertical(
		state.layouts[state.cur].vertical,
		deps.dom.main.clientWidth, deps.dom.main.clientHeight);
	const stack = (): t_stack =>
	{
		const set = state.layouts[state.cur].vertical;

		if (set === undefined)
			return "auto";
		return set ? "vertical" : "side";
	};
	const lines = (): number => state.layouts[state.cur].lines ?? 1;
	const def = (id: string): t_mod_def | undefined =>
		defs.find((d) => d.id === id);
	const el_of = (id: string): HTMLElement => mod_element(deps.dom, id);
	const grid_on = (): boolean => board_on(slots());
	const cells = (): t_cells => board_shown(slots(), shown_ids(), vertical());

	/* 2. which slots show: known, nerd only in nerd mode, chain with a stack */
	const slot_on = (sl: t_slot): boolean =>
	{
		if (!MODULE_IDS.includes(sl.id))
			return false;
		if (sl.nerd && deps.view.nerd_level() === 0)
			return false;
		return !(sl.id === "chain" && !deps.player.ee_active());
	};
	const shown_ids = (): string[] =>
		slots().filter(slot_on).map((sl) => sl.id);

	/* 3. save: PUT the layouts and the sources after a quiet moment */
	function save(): void
	{
		if (timer !== null)
			deps.clear_timer(timer);
		timer = deps.set_timer(() =>
		{
			timer = null;
			const body = {
				cur: state.cur, layouts: state.layouts,
				sources: deps.get_sources(),
			};

			deps.put_json("/layout", body).catch(() => undefined);
		}, SAVE_QUIET_MS);
	}

	/* an edit: the page re-applies the view, and the file is saved */
	function edited(): void
	{
		deps.on_change();
		save();
	}

	/* every module glides from where it was to where apply put it */
	function apply(): void
	{
		const before = glide_measure(defs.map((d) => d.el));

		deps.dom.main.classList.toggle("vertical", vertical());
		deps.dom.main.classList.toggle("grid", grid_on());
		if (grid_on())
			apply_board();
		else
			apply_lines();
		park();
		deps.queue_layout();
		glide_play(before, held ? el_of(held) : null);
	}

	/* a hand-arranged layout: each shown module on its cell of the grid */
	function apply_board(): void
	{
		const at = cells();

		deps.dom.lines.forEach((el, i) => el.classList.toggle("off", i > 0));
		for (const sl of slots())
		{
			const d = def(sl.id);

			if (!d)
				continue;
			deps.dom.lines[0].appendChild(d.el);
			d.el.classList.toggle("off", !at[sl.id]);
			const area = at[sl.id] ? board_area(at[sl.id]) : "";

			if (d.el.style.gridArea !== area)
				d.el.style.gridArea = area;
		}
	}

	/* dealt lines: the modules in slot order, sized by the width tables */
	function apply_lines(): void
	{
		/* 1. the lines the shown modules are dealt into */
		const seen = new Set<string>();
		const table = width_table(deps.view);
		const sizes = layout_line_sizes(shown_ids().length, lines());
		let line = 0;
		let in_line = 0;

		deps.dom.lines.forEach((el, i) =>
			el.classList.toggle("off", i >= sizes.length));

		/* 2. each module into its line in slot order; a hidden one rides
			along in the line it would be in */
		for (const sl of slots())
		{
			const d = def(sl.id);

			if (!d || seen.has(sl.id))
				continue;
			seen.add(sl.id);
			const on = slot_on(sl);

			if (on && in_line === sizes[line] && line < sizes.length - 1)
			{
				line++;
				in_line = 0;
			}
			if (on)
				in_line++;
			deps.dom.lines[line].appendChild(d.el);
			d.el.classList.toggle("off", !on);
			if (d.el.style.gridArea)
				d.el.style.gridArea = "";
			if (d.square)
				continue;
			const depth_k = deps.view.depth(sl.id) === 2 ? 3 : 1;
			const base = (table[sl.id] ?? 1) * sl.w * depth_k;
			const grow = String(+base.toFixed(3));

			if (d.el.style.flexGrow !== grow)
				d.el.style.flexGrow = grow;
		}

	}

	/* the modules no slot names wait in #parking */
	function park(): void
	{
		const named = new Set(slots().map((sl) => sl.id));

		for (const d of defs)
		{
			if (!named.has(d.id) && d.el.parentElement !== deps.dom.parking)
				deps.dom.parking.appendChild(d.el);
		}
	}

	/* #main has a new size: the auto direction again, and the radar, a
		square fitted to #main, written only when it changed */
	function fit(): void
	{
		const main = deps.dom.main;
		const vert = vertical();

		if (main.classList.contains("vertical") !== vert)
		{
			main.classList.toggle("vertical", vert);
			if (grid_on())
				apply_board();
		}
		const used = layout_line_sizes(shown_ids().length, lines()).length;
		const radar = cells().radar;
		const px = grid_on() && radar
			? board_square_px(radar, main.clientWidth, main.clientHeight)
			: layout_square_px(vert, main.clientWidth, main.clientHeight, used);
		const side = `${px}px`;
		const st = deps.dom.radar_wrap.style;

		if (st.width !== side)
			st.width = side;
		if (st.height !== side)
			st.height = side;
	}

	/* the grid lines over #main, and the cell a carried module would take */
	function overlay(on: boolean, ghost: t_grid_cell | null): void
	{
		const g = deps.dom.grid_ghost;

		deps.dom.grid_overlay.classList.toggle("on", on);
		g.classList.toggle("on", on && ghost !== null);
		if (!ghost)
			return;
		g.style.left = `${ghost.x / GRID * 100}%`;
		g.style.top = `${ghost.y / GRID * 100}%`;
		g.style.width = `${ghost.w / GRID * 100}%`;
		g.style.height = `${ghost.h / GRID * 100}%`;
	}

	async function load(): Promise<t_layout_file | null>
	{
		let reply: unknown;

		try
		{
			reply = await deps.fetch_json("/layout");
		}
		catch
		{
			return null;
		}
		return layout_read(state, reply);
	}

	return {
		shown_ids, slots, def, vertical, stack, lines, apply, fit, load, save,
		cur: () => state.cur,
		names: () => state.layouts.map((l) => l.name),
		defs: () => defs,
		switch_to(i)
		{
			state.cur = i;
			edited();
		},
		move_focused(focus, dir)
		{
			const swap = grid_on() ? board_swap_visible : edit_swap_visible;

			if (!swap(slots(), shown_ids(), focus, dir))
				return focus;
			edited();
			return focus + dir;
		},
		move_slot(id, target, after)
		{
			const done = grid_on()
				? board_arrange(slots(), {
					kind: "insert", id, target,
					side: (vertical() ? ["t", "b"] : ["l", "r"])[+after] as
						t_side,
				}, vertical())
				: edit_move_slot(slots(), id, target, after);

			if (done)
				edited();
		},
		choose(mode, at, id)
		{
			/* on the board, add splits a cell; one that cannot goes back to
				dealt lines */
			const board = mode === "add" && grid_on();

			const aspect = board_aspect(deps.dom, vertical());

			if (!board || !board_add(slots(), at, id, aspect))
			{
				if (board)
					board_clear(slots());
				edit_choose(slots(), mode, at, id);
			}
			edited();
		},
		remove_at(i)
		{
			const done = grid_on() && board_remove(slots(), i);

			if (!done && grid_on())
				board_clear(slots());
			if (done || edit_remove(slots(), i))
				edited();
		},
		scale_width(i, factor)
		{
			const scale = grid_on() ? board_scale : edit_scale;

			if (scale(slots(), i, factor))
				edited();
		},
		toggle_nerd_only(i)
		{
			if (edit_toggle_nerd(slots(), i))
				edited();
		},
		cycle_stack()
		{
			/* auto, side by side, top to bottom, auto (no field) */
			const cur = state.layouts[state.cur];
			const now = stack();

			if (now === "auto")
				cur.vertical = false;
			else if (now === "side")
				cur.vertical = true;
			else
				delete cur.vertical;
			edited();
		},
		cycle_lines()
		{
			/* dealt again: a hand arrangement gives way to the lines */
			const cur = state.layouts[state.cur];
			const next = grid_on() ? lines() : (lines() % LINES_MAX) + 1;

			board_clear(cur.slots);
			if (next === 1)
				delete cur.lines;
			else
				cur.lines = next;
			edited();
		},
		reset_current()
		{
			state.layouts[state.cur] = layout_defaults()[state.cur];
			edited();
		},
		grid_on, cells, hold: (id) =>
		{
			held = id;
		},
		freeze()
		{
			if (grid_on())
				return true;
			const screen = { dom: deps.dom, el_of, vertical: vertical() };

			if (!board_freeze(screen, slots(), shown_ids()))
				return false;
			edited();
			return true;
		},
		snapshot: () => structuredClone(state.layouts[state.cur]),
		restore(saved)
		{
			state.layouts[state.cur] = structuredClone(saved);
			edited();
		},
		arrange(op)
		{
			if (!grid_on() || !board_arrange(slots(), op, vertical()))
				return false;
			edited();
			return true;
		},
		overlay: (on, ghost) => overlay(on, ghost ?? null),
		flash_grid()
		{
			overlay(true, null);
			if (flash !== null)
				deps.clear_timer(flash);
			flash = deps.set_timer(() =>
			{
				flash = null;
				if (!held)
					overlay(false, null);
			}, FLASH_MS);
		},
	};
}
