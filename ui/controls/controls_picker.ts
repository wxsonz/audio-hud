// The module picker, the source picker, and drag and drop of modules.
// The edits of the slots are in ui/layout.
import { lib_clamp } from "../../lib/index.ts";
import { format_escape } from "../format/index.ts";
import type { t_sources } from "../../shared/index.ts";
import type { t_mod_def } from "../layout/index.ts";
import type { t_controls_deps, t_controls_state } from "./controls_types.ts";

/* the picker is a grid of three columns: j and k move by a row */
const PICK_COLS = 3;

type t_src_item = { label: string; key: string; corked: boolean };

/* the cell moved by one key of the grid, or 0 when the key is not a move */
function grid_step(k: string): number
{
	if (k === "l" || k === "ArrowRight")
		return 1;
	if (k === "h" || k === "ArrowLeft")
		return -1;
	if (k === "j" || k === "ArrowDown")
		return PICK_COLS;
	if (k === "k" || k === "ArrowUp")
		return -PICK_COLS;
	return 0;
}

function grid_wrap(sel: number, step: number, n: number): number
{
	return (sel + step + n) % n;
}

/* ---------- the module picker ---------- */

export function picker_open(
	deps: t_controls_deps, st: t_controls_state,
	mode: "swap" | "add", at: number): void
{
	/* 1. the first cell: the slot's own module, or the first one not shown */
	const slots = deps.layout.slots();
	const defs = deps.layout.defs();
	const cur_id = slots[at]?.id;
	let sel = defs.findIndex((d) => d.id === cur_id);

	if (mode === "add")
		sel = defs.findIndex((d) => !slots.some((x) => x.id === d.id));
	/* 2. open and draw */
	st.pick = { mode, at, sel: Math.max(0, sel) };
	picker_render(deps, st);
}

export function picker_close(
	deps: t_controls_deps, st: t_controls_state): void
{
	st.pick = null;
	deps.dom.picker.classList.remove("on");
	deps.hover.hide();
}

export function picker_render(
	deps: t_controls_deps, st: t_controls_state): void
{
	const pick = st.pick;

	if (!pick)
	{
		picker_close(deps, st);
		return;
	}
	/* 1. the grid: used modules are dim, the selected one is lit */
	const el = deps.dom.picker;
	const defs = deps.layout.defs();
	const slots = deps.layout.slots();
	const used = new Set(slots.map((x) => x.id));
	let html = `<div class="hd">${pick.mode} visualizer`
		+ " · hjkl · enter · esc</div>";

	defs.forEach((d, i) =>
	{
		const sel = i === pick.sel ? "sel" : "";
		const cls = sel + (used.has(d.id) ? " used" : "");
		const shown = used.has(d.id) ? "<i> ·shown</i>" : "";

		html += `<div data-i="${i}" class="${cls}">${d.title}${shown}</div>`;
	});
	el.innerHTML = html;
	el.classList.add("on");
	/* 2. next to the slot's module, kept inside the window */
	const slot = slots[pick.at];
	const mod = slot ? deps.layout.def(slot.id)?.el : undefined;
	const anchor = mod && mod.parentElement === deps.dom.main
		? mod : deps.dom.main;
	const r = anchor.getBoundingClientRect();
	const v = deps.viewport();
	const w = el.offsetWidth;
	const h = el.offsetHeight;
	const x = lib_clamp(r.left, 2, v.w - w - 2);
	const y = lib_clamp(r.top, 2, v.h - h - 2);

	el.style.left = `${x}px`;
	el.style.top = `${y}px`;
	/* 3. what the selected module is */
	const d = defs[pick.sel];

	deps.hover.show(`${d.title}: ${d.desc}`, x + w, y + 14);
}

export function picker_choose(
	deps: t_controls_deps, st: t_controls_state, i: number): void
{
	const pick = st.pick;

	if (!pick)
		return;
	/* the layout trades or inserts; the focus follows the chosen module */
	const id = deps.layout.defs()[i].id;

	deps.layout.choose(pick.mode, pick.at, id);
	picker_close(deps, st);
	deps.view.set_focus(deps.layout.shown_ids().indexOf(id));
	deps.apply_view();
}

/* a key while the module picker is open; always used up */
export function picker_key(
	deps: t_controls_deps, st: t_controls_state, k: string): void
{
	const pick = st.pick;

	if (!pick)
		return;
	/* 1. close or choose */
	if (k === "Escape" || k === "s")
		picker_close(deps, st);
	else if (k === "Enter" || k === " ")
		picker_choose(deps, st, pick.sel);
	else if (grid_step(k) !== 0)
	{
		/* 2. or move on the grid, wrapping */
		const n = deps.layout.defs().length;

		pick.sel = grid_wrap(pick.sel, grid_step(k), n);
		picker_render(deps, st);
	}
}

/* ---------- the source picker ---------- */

/* all apps, then the apps playing now, then chosen ones that are not */
function src_items(deps: t_controls_deps): t_src_item[]
{
	const seen = new Set<string>();
	const out: t_src_item[] = [{ label: "all apps", key: "*", corked: false }];

	/* 1. the apps with a stream now, once each */
	for (const a of deps.player.apps())
	{
		const k = a.app.toLowerCase();

		if (seen.has(k))
			continue;
		seen.add(k);
		out.push({ label: a.app, key: k, corked: a.corked });
	}
	/* 2. the chosen apps that have no stream now */
	for (const k of deps.player.sources().apps)
	{
		if (seen.has(k))
			continue;
		seen.add(k);
		out.push({ label: k, key: k, corked: true });
	}
	return out;
}

export function src_open(deps: t_controls_deps, st: t_controls_state): void
{
	st.spick = { sel: 0 };
	src_render(deps, st);
}

export function src_close(deps: t_controls_deps, st: t_controls_state): void
{
	st.spick = null;
	deps.dom.picker.classList.remove("on");
	deps.hover.hide();
}

/* the dot before an item: listening, left out, or neither */
function src_mark(key: string, src: t_sources): string
{
	if (key === "*")
		return src.mode === "all" ? "● " : "· ";
	if (!src.apps.includes(key))
		return "· ";
	return src.mode === "only" ? "● " : "✕ ";
}

function src_tip(src: t_sources): string
{
	if (src.mode === "all")
		return "listening to everything on the tap";
	if (src.mode === "only")
		return `listening only to ${src.apps.join(", ")}`;
	return `listening to all apps but ${src.apps.join(", ")}`;
}

export function src_render(
	deps: t_controls_deps, st: t_controls_state): void
{
	const spick = st.spick;

	if (!spick)
		return;
	/* 1. the list */
	const el = deps.dom.picker;
	const src = deps.player.sources();
	const items = src_items(deps);
	let html = `<div class="hd">sources · enter listen to · x leave out`
		+ " · esc</div>";

	spick.sel = lib_clamp(spick.sel, 0, items.length - 1);
	items.forEach((it, i) =>
	{
		const sel = i === spick.sel ? "sel" : "";
		const cls = sel + (it.corked ? " used" : "");
		const paused = it.corked ? "<i> ·paused</i>" : "";

		html += `<div data-s="${i}" class="${cls}">${src_mark(it.key, src)}`
			+ `${format_escape(it.label)}${paused}</div>`;
	});
	el.innerHTML = html;
	el.classList.add("on");
	/* 2. under the lane, at the right edge */
	const v = deps.viewport();
	const w = el.offsetWidth;
	const r = deps.dom.lane.getBoundingClientRect();

	el.style.left = `${Math.max(2, v.w - w - 4)}px`;
	el.style.top = `${r.bottom + 2}px`;
	deps.hover.show(src_tip(src), v.w - w - 330, r.bottom + 30);
}

/* enter listens to the app, x leaves it out; the first item is all apps */
function src_toggle(
	deps: t_controls_deps, st: t_controls_state,
	i: number, leave_out: boolean): void
{
	const it = src_items(deps)[i];

	if (!it)
		return;
	/* 1. the new sources */
	const cur = deps.player.sources();
	let next: t_sources = { mode: "all", apps: [] };

	if (it.key !== "*")
	{
		const mode = leave_out ? "except" : "only";
		const base = cur.mode === mode ? cur.apps : [];
		const apps = base.includes(it.key)
			? base.filter((a) => a !== it.key) : [...base, it.key];

		if (apps.length)
			next = { mode, apps };
	}
	/* 2. the capture restarts, the layout file keeps the sources */
	deps.nowplaying.set_sources(next);
	deps.layout.save();
	src_render(deps, st);
}

/* a key while the source picker is open; always used up */
export function src_key(
	deps: t_controls_deps, st: t_controls_state, k: string): void
{
	const spick = st.spick;

	if (!spick)
		return;
	/* 1. close, listen to, or leave out */
	if (k === "Escape" || k === "f")
		src_close(deps, st);
	else if (k === "Enter" || k === " ")
		src_toggle(deps, st, spick.sel, false);
	else if (k === "x")
		src_toggle(deps, st, spick.sel, true);
	else if (grid_step(k) !== 0)
	{
		/* 2. or move on the grid, wrapping */
		const n = src_items(deps).length;

		spick.sel = grid_wrap(spick.sel, grid_step(k), n);
		src_render(deps, st);
	}
}

/* ---------- the listeners of the pickers and of drag and drop ---------- */

/* a click on a cell of the picker, and any click outside it */
function picker_listen(
	deps: t_controls_deps, st: t_controls_state, win: Window): void
{
	/* 1. a click on a cell: leave out (shift) or listen to, or pick */
	deps.dom.picker.addEventListener("mousedown", (e: MouseEvent) =>
	{
		const target = e.target as HTMLElement;
		const el = target.closest<HTMLElement>("[data-i], [data-s]");

		e.preventDefault();
		if (el?.dataset.s != null)
			src_toggle(deps, st, Number(el.dataset.s), e.shiftKey);
		else if (el?.dataset.i != null)
			picker_choose(deps, st, Number(el.dataset.i));
	});
	/* 2. a click anywhere else closes the picker */
	win.addEventListener("mousedown", (e: MouseEvent) =>
	{
		if (deps.dom.picker.contains(e.target as Node))
			return;
		if (st.pick)
			picker_close(deps, st);
		if (st.spick)
			src_close(deps, st);
	});
}

function drop_clear(deps: t_controls_deps): void
{
	for (const d of deps.layout.defs())
		d.el.classList.remove("drop-before", "drop-after");
}

/* the listeners of one module: it can be dragged, dropped on, double-clicked */
function drag_module(
	deps: t_controls_deps, st: t_controls_state, d: t_mod_def): void
{
	/* 1. start and end of a drag */
	d.el.draggable = true;
	d.el.addEventListener("dragstart", (e: DragEvent) =>
	{
		st.drag_id = d.id;
		d.el.classList.add("dragging");
		deps.hover.hide();
		e.dataTransfer?.setData("text/plain", d.id);
	});
	d.el.addEventListener("dragend", () =>
	{
		d.el.classList.remove("dragging");
		drop_clear(deps);
		st.drag_id = "";
	});
	/* 2. over it: a mark on the left or the right half (top or bottom half
		when the layout is vertical) */
	d.el.addEventListener("dragover", (e: DragEvent) =>
	{
		if (!st.drag_id || st.drag_id === d.id)
			return;
		e.preventDefault();
		const r = d.el.getBoundingClientRect();
		let after = e.clientX > r.left + r.width / 2;

		if (deps.layout.vertical())
			after = e.clientY > r.top + r.height / 2;
		const cls = after ? "drop-after" : "drop-before";

		if (d.el.classList.contains(cls))
			return;
		drop_clear(deps);
		d.el.classList.add(cls);
	});
	/* 3. dropped on it, or double-clicked */
	d.el.addEventListener("drop", (e: DragEvent) =>
	{
		e.preventDefault();
		const after = d.el.classList.contains("drop-after");

		drop_clear(deps);
		drag_drop(deps, st, d.id, after);
	});
	d.el.addEventListener("dblclick", () =>
	{
		const i = deps.layout.slots().findIndex((x) => x.id === d.id);

		if (i < 0)
			return;
		deps.view.set_focus(deps.layout.shown_ids().indexOf(d.id));
		deps.apply_view();
		picker_open(deps, st, "swap", i);
	});
}

/* the dragged module goes before or after `target`; the focus follows it */
function drag_drop(
	deps: t_controls_deps, st: t_controls_state,
	target: string, after: boolean): void
{
	const id = st.drag_id;

	if (!id || id === target)
		return;
	deps.layout.move_slot(id, target, after);
	deps.view.set_focus(deps.layout.shown_ids().indexOf(id));
	deps.apply_view();
}

export function picker_install(
	deps: t_controls_deps, st: t_controls_state, win: Window): void
{
	picker_listen(deps, st, win);
	for (const d of deps.layout.defs())
		drag_module(deps, st, d);
}
