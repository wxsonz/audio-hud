// ui/layout: the owner of the slots and the current layout index; puts the
// module elements in order and sizes them.
import type
{
	t_layout_file, t_slot, t_sources,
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
	FULL_W, GLANCE_W, MOD_META, MODULE_IDS, NERD_W,
} from "./layout_defs.ts";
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

const SAVE_QUIET_MS = 300;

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

	const slots = (): t_slot[] => state.layouts[state.cur].slots;
	const def = (id: string): t_mod_def | undefined =>
		defs.find((d) => d.id === id);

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

	function apply(): void
	{
		/* 1. shown modules go into #main in slot order */
		const seen = new Set<string>();
		const table = width_table(deps.view);

		for (const sl of slots())
		{
			const d = def(sl.id);

			if (!d || seen.has(sl.id))
				continue;
			seen.add(sl.id);
			deps.dom.main.appendChild(d.el);
			d.el.classList.toggle("off", !slot_on(sl));
			if (d.square)
				continue;
			const depth_k = deps.view.depth(sl.id) === 2 ? 3 : 1;
			const base = (table[sl.id] ?? 1) * sl.w * depth_k;
			const grow = String(+base.toFixed(3));

			if (d.el.style.flexGrow !== grow)
				d.el.style.flexGrow = grow;
		}

		/* 2. the rest wait in #parking */
		for (const d of defs)
		{
			if (!seen.has(d.id) && d.el.parentElement !== deps.dom.parking)
				deps.dom.parking.appendChild(d.el);
		}
		deps.queue_layout();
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
		shown_ids, slots, def, apply, load, save,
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
			if (!edit_swap_visible(slots(), shown_ids(), focus, dir))
				return focus;
			edited();
			return focus + dir;
		},
		move_slot(id, target, after)
		{
			if (edit_move_slot(slots(), id, target, after))
				edited();
		},
		choose(mode, at, id)
		{
			edit_choose(slots(), mode, at, id);
			edited();
		},
		remove_at(i)
		{
			if (edit_remove(slots(), i))
				edited();
		},
		scale_width(i, factor)
		{
			if (edit_scale(slots(), i, factor))
				edited();
		},
		toggle_nerd_only(i)
		{
			if (edit_toggle_nerd(slots(), i))
				edited();
		},
		reset_current()
		{
			state.layouts[state.cur] = layout_defaults()[state.cur];
			edited();
		},
	};
}
