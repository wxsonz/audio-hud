// The right-click menu: every control for the mouse, each item showing its key.
// The key half is in controls.ts.
import { TONE_SMOOTH } from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";
import { format_escape, format_signed } from "../format/index.ts";
import type { t_stack } from "../layout/index.ts";
import { view_max_depth } from "../view/index.ts";
import { picker_close, src_close } from "./controls_picker.ts";
import type
{
	t_controls_deps, t_controls_state, t_menu_item, t_run_key,
} from "./controls_types.ts";

type t_column = [string, t_menu_item[]];

/* the direction setting of a layout, as the menu says it */
const STACK_WORDS: Record<t_stack, string> =
	{ auto: "auto", side: "side by side", vertical: "top to bottom" };

export function menu_close(
	deps: t_controls_deps, st: t_controls_state): void
{
	st.ctx_open = false;
	deps.dom.ctx_menu.classList.remove("on");
}

/* run `k` on the module `id`: focus it first, as the keys act on the focus */
function with_focus(
	deps: t_controls_deps, run: t_run_key, id: string, k: string): void
{
	deps.view.set_focus(deps.layout.shown_ids().indexOf(id));
	deps.apply_view();
	run(k);
}

/* the "n" key until the nerd level is `want` */
function nerd_to(deps: t_controls_deps, run: t_run_key, want: number): void
{
	while (deps.view.nerd_level() !== want)
		run("n");
}

function column_view(deps: t_controls_deps, run: t_run_key): t_column
{
	const level = deps.view.nerd_level();

	/* 1. three nerd levels, then the help */
	return ["view", [
		{
			label: "visuals", key: "n", on: level === 0,
			act: () => nerd_to(deps, run, 0),
		},
		{
			label: "numbers", key: "n", on: level === 1,
			act: () => nerd_to(deps, run, 1),
		},
		{
			label: "numbers + visuals", key: "n", on: level === 2,
			act: () => nerd_to(deps, run, 2),
		},
		{ label: "help · all keys", key: "?", act: () => run("?") },
	]];
}

function column_layout(
	deps: t_controls_deps, run: t_run_key, id: string | null): t_column
{
	/* 1. one item per layout, the current one marked */
	const cur = deps.layout.cur();
	const items: t_menu_item[] = deps.layout.names().map((name, i) => (
	{
		label: name, key: String(i + 1), on: i === cur,
		act: () => run(String(i + 1)),
	}));

	/* 2. add, after the module under the pointer */
	items.push({
		label: "add visualizer…", key: "+",
		act: () =>
		{
			if (id)
				with_focus(deps, run, id, "+");
			else
				run("+");
		},
	});
	/* 3. the direction (auto says what it chose), the lines, reset */
	const vertical = deps.layout.vertical();
	const lines = deps.layout.lines();
	let stack = `stack: ${STACK_WORDS[deps.layout.stack()]}`;

	if (deps.layout.stack() === "auto")
		stack += vertical ? " (top to bottom)" : " (side by side)";
	items.push({ label: stack, key: "v", act: () => run("v") });
	items.push({
		label: `${vertical ? "columns" : "rows"}: ${lines}`,
		key: "g", act: () => run("g"),
	});
	items.push({ label: "reset this layout", key: "R", act: () => run("R") });
	items.push(...place_items(deps));
	return ["layout", items];
}

/* the places: one item each, this window's marked, then a new one; a
 * place has its own layouts and look (decision 015) */
function place_items(deps: t_controls_deps): t_menu_item[]
{
	const cur = deps.place();
	const items: t_menu_item[] = deps.places().map((name) => (
	{
		label: `place: ${name}`, on: name === cur,
		act: () =>
		{
			if (name !== cur)
				deps.go_place(name);
		},
	}));

	items.push({ label: "new place (copy of this one)", act: deps.new_place });
	return items;
}

/* the modules that read the engine's long-term averages */
const SMOOTH_IDS = ["tone", "bal"];

/* the smoothing of tone and balance, one item per TONE_SMOOTH row, the
 * page's setting marked */
function smooth_items(deps: t_controls_deps, id: string): t_menu_item[]
{
	if (!SMOOTH_IDS.includes(id))
		return [];
	const cur = deps.view.tone_smooth();

	return TONE_SMOOTH.map(([name]) => (
	{
		label: `smoothing: ${name}`, on: name === cur,
		act: () => deps.set_tone_smooth(name),
	}));
}

/* the spectrogram's bands aligned in time, on or off: one item */
function align_items(deps: t_controls_deps, id: string): t_menu_item[]
{
	if (id !== "spec")
		return [];
	const on = deps.view.spec_align();

	return [{
		label: "bands aligned in time", on,
		act: () => deps.set_spec_align(!on),
	}];
}

/* the radar's second picture, the left-right map, on or off: one item */
function map_items(deps: t_controls_deps, id: string): t_menu_item[]
{
	if (id !== "radar")
		return [];
	const on = deps.view.radar_map();

	return [{
		label: "left–right map", on,
		act: () =>
		{
			deps.view.set_radar_map(!on);
			deps.apply_view();
		},
	}];
}

/* glance, numbers and wide of one module (the spectrogram has no numbers) */
function depth_items(deps: t_controls_deps, id: string): t_menu_item[]
{
	/* 1. a module with no deeper face has no items */
	if (!view_max_depth(id))
		return [];
	const d = deps.view.depth(id);
	const set = (n: number): void =>
	{
		deps.view.set_depth(id, n);
		deps.apply_view();
	};
	const items: t_menu_item[] = [
		{ label: "glance", on: d === 0, act: () => set(0) },
	];

	/* 2. the spectrogram goes from glance to wide */
	if (id !== "spec")
		items.push({ label: "numbers", on: d === 1, act: () => set(1) });
	items.push({ label: "wide", on: d === 2, act: () => set(2) });
	return items;
}

function column_module(
	deps: t_controls_deps, run: t_run_key, id: string): t_column | null
{
	const def = deps.layout.def(id);

	if (!def)
		return null;
	/* 1. the actions that run a key on the focused module; the words follow
		the direction of the stack */
	const sl = deps.layout.slots().find((x) => x.id === id);
	const act = (k: string) => (): void => with_focus(deps, run, id, k);
	const [back, ahead, more, less] = deps.layout.vertical()
		? ["up", "down", "taller", "shorter"]
		: ["left", "right", "wider", "narrower"];
	const items: t_menu_item[] = [
		{ label: "swap for…", key: "s", act: act("s") },
		{ label: `move ${back}`, key: "H", act: act("H") },
		{ label: `move ${ahead}`, key: "L", act: act("L") },
	];

	/* 2. size (a square module has none), depth, nerd-only, remove */
	if (!def.square)
	{
		items.push({ label: more, key: ">", act: act(">") });
		items.push({ label: less, key: "<", act: act("<") });
	}
	items.push(...depth_items(deps, id));
	items.push(...smooth_items(deps, id));
	items.push(...align_items(deps, id));
	items.push(...map_items(deps, id));
	items.push({
		label: "only in nerd mode", key: "o", on: !!sl?.nerd, act: act("o"),
	});
	items.push({ label: "remove", key: "x", act: act("x") });
	return [def.title, items];
}

/* what the sources are now, as the first audio item says it */
function sources_label(mode: string, apps: string[]): string
{
	if (mode === "all")
		return "all apps";
	if (mode === "only")
		return `only ${apps.join("+")}`;
	return `all − ${apps.join(",")}`;
}

function column_audio(deps: t_controls_deps, run: t_run_key): t_column
{
	/* 1. the source, and the tap when it is ours to choose (all apps) */
	const src = deps.player.sources();
	const linux = !!deps.player.chain()?.graph;
	const view = deps.view;
	const items: t_menu_item[] = [
		{
			label: `sources: ${sources_label(src.mode, src.apps)}…`,
			key: "f", act: () => run("f"),
		},
	];

	if (linux && src.mode === "all")
	{
		let label = "tap: after Easy Effects";

		if (deps.player.tap() === "track")
			label = "tap: before Easy Effects";
		items.push({ label, key: "a", act: () => run("a") });
	}
	/* 2. the spectrogram, the pause and the track */
	let tilt = "tilt: per Hz";

	if (view.tilt())
		tilt = "tilt: pink-flat";
	const gain = format_signed(view.spec_gain_db(), 0);
	let pause = "pause";

	if (view.paused())
		pause = "resume";
	items.push(
		{
			label: `palette: ${deps.palette_name()}`,
			key: "p", act: () => run("p"),
		},
		{
			label: deps.even_contrast()
				? "contrast: even" : "contrast: as the theme",
			act: () =>
			{
				deps.set_even_contrast(!deps.even_contrast());
				deps.redraw_spectrogram();
			},
		},
		{ label: tilt, key: "t", act: () => run("t") },
		{ label: `gain ${gain} dB · +6`, key: "]", act: () => run("]") },
		{ label: "gain −6", key: "[", act: () => run("[") },
		{ label: pause, key: "space", act: () => run(" ") },
		{ label: "reset track stats", key: "r", act: () => run("r") },
		{ label: "copy track card", key: "c", act: () => run("c") },
		{ label: "copy diagnostics", key: "D", act: () => run("D") },
	);
	/* 3. the update check: a request, the page keeps the setting */
	const check = deps.update_on();

	items.push({
		label: `check for updates: ${check ? "on" : "off"}`,
		act: () => deps.set_update_check(!check),
	});
	return ["audio", items];
}

/* the menu as html; every item is remembered by its index (data-c) */
function menu_html(st: t_controls_state, cols: t_column[]): string
{
	let html = "";

	/* 1. each column, each item numbered as it is written */
	st.ctx_items = [];
	for (const [title, items] of cols)
	{
		html += `<div class="col">`
			+ `<div class="hd">${format_escape(title)}</div>`;
		for (const it of items)
		{
			let dot = "";
			let key = "";

			st.ctx_items.push(it);
			if (it.on != null)
				dot = it.on ? "● " : "○ ";
			if (it.key)
				key = `<i>${format_escape(it.key)}</i>`;
			html += `<div class="it" data-c="${st.ctx_items.length - 1}">`
				+ `${dot}${format_escape(it.label)}${key}</div>`;
		}
		html += "</div>";
	}
	return html;
}

export function menu_open(
	deps: t_controls_deps, st: t_controls_state,
	run: t_run_key, at: { x: number; y: number; id: string | null }): void
{
	/* 1. the columns: view, layout, the module under the pointer, audio */
	const cols: t_column[] = [
		column_view(deps, run),
		column_layout(deps, run, at.id),
	];
	const mod = at.id ? column_module(deps, run, at.id) : null;

	if (mod)
		cols.push(mod);
	cols.push(column_audio(deps, run));
	/* 2. draw it, closing what else is open */
	const el = deps.dom.ctx_menu;

	el.innerHTML = menu_html(st, cols);
	deps.hover.hide();
	picker_close(deps, st);
	src_close(deps, st);
	el.classList.add("on");
	st.ctx_open = true;
	/* 3. place it inside the window */
	const v = deps.viewport();

	const x_max = Math.max(2, v.w - el.offsetWidth - 2);
	const y_max = Math.max(2, v.h - el.offsetHeight - 2);

	el.style.left = `${lib_clamp(at.x, 2, x_max)}px`;
	el.style.top = `${lib_clamp(at.y, 2, y_max)}px`;
}

/* the menu button in the lane: a click opens the menu under it, or closes it */
function menu_from_button(
	deps: t_controls_deps, st: t_controls_state, run: t_run_key): void
{
	if (st.ctx_open)
	{
		menu_close(deps, st);
		return;
	}
	const r = deps.dom.menu_btn.getBoundingClientRect();

	menu_open(deps, st, run, { x: r.left, y: r.bottom + 2, id: null });
}

/* the listeners of the menu: open, run an item, close on an outside click */
export function menu_install(
	deps: t_controls_deps, st: t_controls_state,
	run: t_run_key, win: Window): void
{
	const el = deps.dom.ctx_menu;
	const btn = deps.dom.menu_btn;

	/* 1. a right click opens it on the module under the pointer */
	win.addEventListener("contextmenu", (e: MouseEvent) =>
	{
		const mod = (e.target as HTMLElement).closest<HTMLElement>(".mod");

		e.preventDefault();
		menu_open(deps, st, run, {
			x: e.clientX, y: e.clientY, id: mod?.dataset.m ?? null,
		});
	});
	/* 2. a click on an item closes the menu and runs the item */
	el.addEventListener("mousedown", (e: MouseEvent) =>
	{
		const from = e.target as HTMLElement;
		const target = from.closest<HTMLElement>("[data-c]");

		e.preventDefault();
		e.stopPropagation();
		if (!target)
			return;
		const it = st.ctx_items[Number(target.dataset.c)];

		menu_close(deps, st);
		it?.act();
	});
	/* 3. the menu button: its press stays away from the window (a drag) */
	btn.addEventListener("mousedown", (e: MouseEvent) =>
	{
		e.stopPropagation();
	});
	btn.addEventListener("click", () => menu_from_button(deps, st, run));
	/* 4. a click anywhere else closes it */
	win.addEventListener("mousedown", (e: MouseEvent) =>
	{
		if (st.ctx_open && !el.contains(e.target as Node))
			menu_close(deps, st);
	});
}
