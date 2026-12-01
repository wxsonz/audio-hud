// ui/faces: choose each tile's arrangement and write its face into the DOM.
// Moved from hud.ts lines 1315-1413 (arrMode, lab, box, layoutFace).
import type { t_cell } from "../../shared/index.ts";
import type { t_view_view } from "../../shared/ui_context.ts";
import type { t_tile_dom } from "../page/index.ts";
import { face_plan, face_visible_length, FACE_ROUND } from "./faces_pack.ts";
import type { t_plan } from "./faces_pack.ts";

export type t_faces_deps =
{
	view: t_view_view;
	tiles: Record<string, t_tile_dom>;
	/* ids of the nerd-only tiles: track, chain */
	extra_ids: readonly string[];
	request_layout: () => void;
};

export type t_faces =
{
	layout: (id: string, cells: t_cell[]) => void;
	arr_mode: (id: string) => string;
	carries_values: (id: string) => boolean;
};

/* the plan last written for each tile id (slots only grow) */
type t_plans = Map<string, t_plan>;

/* num: text fills the tile; stack: picture on top; side: picture beside */
function faces_arr_mode(deps: t_faces_deps, id: string): string
{
	/* 1. read the view */
	const depth = deps.view.depth(id);
	const level = deps.view.nerd_level();

	/* 2. nerd-only tiles show only in nerd mode */
	if (deps.extra_ids.includes(id))
	{
		if (level === 0)
			return "";
		return id === "track" ? "side" : "stack";
	}

	/* 3. depth first, then the nerd level */
	if (depth === 2)
		return "side";
	if (depth === 1 || level === 1)
		return "num";
	if (level === 2)
		return FACE_ROUND.has(id) ? "side" : "stack";
	return "";
}

function faces_box(el: HTMLElement, rect: number[]): void
{
	const [x, y, w, h] = rect;
	const st = el.style;

	st.left = `${x}px`;
	st.top = `${y}px`;
	st.width = `${Math.max(0, w)}px`;
	st.height = `${Math.max(0, h)}px`;
	st.right = "auto";
	st.bottom = "auto";
}

/* the tile has no arrangement any more: take off what we wrote */
function faces_clear(
	plans: t_plans, deps: t_faces_deps, t: t_tile_dom): void
{
	if (!t.sec.dataset.arr)
		return;
	delete t.sec.dataset.arr;
	t.cv.removeAttribute("style");
	t.face.removeAttribute("style");
	plans.delete(t.id);
	deps.request_layout();
}

function faces_write_plan(
	deps: t_faces_deps, t: t_tile_dom, p: t_plan): void
{
	t.sec.dataset.arr = p.mode;
	if (p.mode === "num")
		t.cv.removeAttribute("style");
	else
		faces_box(t.cv, p.pic);
	faces_box(t.face, p.face);
	t.face.style.fontSize = `${p.px.toFixed(1)}px`;
	t.face.style.gridTemplateColumns = `repeat(${p.cols}, max-content)`;
	deps.request_layout();
}

function faces_layout(
	plans: t_plans, deps: t_faces_deps, id: string, cells: t_cell[]): void
{
	const t = deps.tiles[id];
	const mode = faces_arr_mode(deps, id);

	/* 1. no arrangement wanted: clear and stop */
	if (!mode)
	{
		faces_clear(plans, deps, t);
		return;
	}

	/* 2. no room: write nothing */
	const area = t.cv.parentElement as HTMLElement;
	const w = area.clientWidth;
	const h = area.clientHeight;

	if (!w || !h)
		return;

	/* 3. the cells shown: with the picture showing, p0 values live on it */
	const pool = mode === "num" ? cells : cells.filter((c) => c.p > 0);
	const live = pool.map((c) => face_visible_length(c.h));
	const key = `${mode}|${w}|${h}|${pool.length}`;
	let p = plans.get(id);
	const prev = p && p.key === key ? p : null;

	/* 4. re-plan on a new shape, or when a value outgrows its slot */
	if (!prev || live.some((l, j) => l > prev.lens[j]))
	{
		const lens = live.map((l, j) => Math.max(l, prev ? prev.lens[j] : 0));

		const prios = pool.map((c) => c.p);

		p = face_plan({ id, mode, prios, lens, w, h, key });
		plans.set(id, p);
		faces_write_plan(deps, t, p);
	}

	/* 5. the cells' html, only if it changed */
	const html = (p as t_plan).shown
		.map((j) => `<span>${pool[j].h}</span>`).join("");

	if (t.face.innerHTML !== html)
		t.face.innerHTML = html;
}

export function faces_create(deps: t_faces_deps): t_faces
{
	const plans: t_plans = new Map<string, t_plan>();

	return {
		layout: (id, cells) => faces_layout(plans, deps, id, cells),
		arr_mode: (id) => faces_arr_mode(deps, id),
		carries_values: (id) =>
		{
			const mode = faces_arr_mode(deps, id);

			return mode === "stack" || mode === "side";
		},
	};
}
