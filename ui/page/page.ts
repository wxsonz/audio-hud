// ui/page: the typed lookup of the page's elements and the writes that keep
// them current.
import type { t_tile_view } from "../../shared/index.ts";

export const TILE_IDS: readonly string[] = [
	"loud", "rhythm", "tone", "bal", "stereo", "harm", "track", "chain", "func",
	"scale", "neck",
];

export type t_tile_dom =
{
	id: string;
	sec: HTMLElement;
	cv: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	em: HTMLElement;
	nums: HTMLElement;
	face: HTMLElement;
};

export type t_dom =
{
	app: HTMLDivElement;
	main: HTMLDivElement;
	/* the 4 lines inside #main: rows side by side, columns when vertical */
	lines: HTMLDivElement[];
	parking: HTMLDivElement;
	/* over #main while a layout is arranged: the grid units and the cell a
		carried module would take */
	grid_overlay: HTMLDivElement;
	grid_ghost: HTMLDivElement;
	picker: HTMLDivElement;
	ctx_menu: HTMLDivElement;
	tip: HTMLDivElement;
	help: HTMLDivElement;
	lane: HTMLDivElement;
	lane_wave: HTMLDivElement;
	lane_canvas: HTMLCanvasElement;
	lane_right: HTMLDivElement;
	lane_title: HTMLSpanElement;
	lane_artist: HTMLSpanElement;
	lane_nums: HTMLSpanElement;
	/* the lane's status: a problem in words, empty when all is well */
	lane_status: HTMLDivElement;
	win_controls: HTMLElement;
	/* the lane's menu button (right-click works too) */
	menu_btn: HTMLButtonElement;
	/* the nothing-plays line over #main, and its second line */
	empty: HTMLDivElement;
	empty_sub: HTMLElement;
	spec_wrap: HTMLDivElement;
	spec: HTMLCanvasElement;
	spec_axis: HTMLCanvasElement;
	radar_wrap: HTMLDivElement;
	radar: HTMLCanvasElement;
	radar_bg: HTMLCanvasElement;
	tiles: Record<string, t_tile_dom>;
};

// The markup last written to an element, kept on the element: unchanged
// markup is not written again, so a selection inside it survives. A module
// level map would be hidden state (CODE-5), and (el, html) has no other place.
const LAST_HTML = Symbol("last written html");
type t_html_el = HTMLElement & { [LAST_HTML]?: string };

/* the element with this id; a missing one means index.html is broken */
function by_id<E extends HTMLElement>(doc: Document, id: string): E
{
	const el = doc.getElementById(id);

	if (!el)
		throw new Error(`ui/page: #${id} is missing from index.html`);
	return el as E;
}

/* the first descendant that matches, or a throw (the markup is ours) */
function child<E extends Element>(parent: Element, sel: string): E
{
	const el = parent.querySelector(sel);

	if (!el)
		throw new Error(`ui/page: ${sel} is missing in #${parent.id}`);
	return el as E;
}

function ctx_2d(cv: HTMLCanvasElement): CanvasRenderingContext2D
{
	const ctx = cv.getContext("2d");

	if (!ctx)
		throw new Error(`ui/page: no 2d context for #${cv.id}`);
	return ctx;
}

/* one tile: its section, canvas, header word, numbers line and face */
function tile_dom(doc: Document, id: string): t_tile_dom
{
	/* 1. the section, then the parts inside it */
	const sec = by_id<HTMLElement>(doc, `t-${id}`);
	const cv = child<HTMLCanvasElement>(sec, "canvas");

	return {
		id,
		sec,
		cv,
		ctx: ctx_2d(cv),
		em: child<HTMLElement>(sec, "h3 em"),
		nums: child<HTMLElement>(sec, ".nums"),
		face: child<HTMLElement>(sec, ".face"),
	};
}

export function page_dom(doc: Document): t_dom
{
	/* 1. every tile, then the fixed elements of the page */
	const tiles: Record<string, t_tile_dom> = {};

	for (const id of TILE_IDS)
		tiles[id] = tile_dom(doc, id);
	return {
		app: by_id<HTMLDivElement>(doc, "app"),
		main: by_id<HTMLDivElement>(doc, "main"),
		lines: [0, 1, 2, 3].map((i) => by_id<HTMLDivElement>(doc, `line${i}`)),
		parking: by_id<HTMLDivElement>(doc, "parking"),
		grid_overlay: by_id<HTMLDivElement>(doc, "gridOverlay"),
		grid_ghost: by_id<HTMLDivElement>(doc, "gridGhost"),
		picker: by_id<HTMLDivElement>(doc, "picker"),
		ctx_menu: by_id<HTMLDivElement>(doc, "ctx"),
		tip: by_id<HTMLDivElement>(doc, "tip"),
		help: by_id<HTMLDivElement>(doc, "help"),
		lane: by_id<HTMLDivElement>(doc, "lane"),
		lane_wave: by_id<HTMLDivElement>(doc, "laneWave"),
		lane_canvas: by_id<HTMLCanvasElement>(doc, "laneCv"),
		lane_right: by_id<HTMLDivElement>(doc, "laneR"),
		lane_title: by_id<HTMLSpanElement>(doc, "lTitle"),
		lane_artist: by_id<HTMLSpanElement>(doc, "lArtist"),
		lane_nums: by_id<HTMLSpanElement>(doc, "lNums"),
		lane_status: by_id<HTMLDivElement>(doc, "laneS"),
		win_controls: by_id<HTMLElement>(doc, "winctl"),
		menu_btn: by_id<HTMLButtonElement>(doc, "menuBtn"),
		empty: by_id<HTMLDivElement>(doc, "empty"),
		empty_sub: by_id<HTMLElement>(doc, "emptySub"),
		spec_wrap: by_id<HTMLDivElement>(doc, "specWrap"),
		spec: by_id<HTMLCanvasElement>(doc, "spec"),
		spec_axis: by_id<HTMLCanvasElement>(doc, "specAxis"),
		radar_wrap: by_id<HTMLDivElement>(doc, "radarWrap"),
		radar: by_id<HTMLCanvasElement>(doc, "radar"),
		radar_bg: by_id<HTMLCanvasElement>(doc, "radarBg"),
		tiles,
	};
}

/* a class is added or removed only when the section does not have it yet */
function set_class(el: HTMLElement, name: string, on: boolean): void
{
	if (el.classList.contains(name) !== on)
		el.classList.toggle(name, on);
}

/* text as html */
function escaped(text: string): string
{
	return text.replace(/&/g, "&amp;").replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

/* the parts that say something, one span each: the styles show the leading
 * ones that fit and hide the rest whole */
function parts_html(parts: string[]): string
{
	return parts.filter((p) => p !== "").map((p) => `<span>${p}</span>`)
		.join("");
}

export function page_set_tile(t: t_tile_dom, view: t_tile_view): void
{
	/* 1. the header words and the numbers line */
	page_set_html(t.em, parts_html(view.em.map(escaped)));
	page_set_html(t.nums, parts_html(view.nums));
	/* 2. the warn and alert classes of the section */
	set_class(t.sec, "warn", view.level === 1);
	set_class(t.sec, "alert", view.level === 2);
}

/* the lane's status: its words and its level ("bad", "info" or ""), each
 * written only when it differs */
export function page_set_status(
	el: HTMLElement, text: string, level: string): void
{
	page_set_text(el, text);
	for (const name of ["bad", "info"])
		set_class(el, name, name === level);
}

/* a class "on" is set or removed only when it differs (a plain show/hide) */
export function page_set_on(el: HTMLElement, on: boolean): void
{
	set_class(el, "on", on);
}

export function page_set_text(el: HTMLElement, text: string): void
{
	if (el.textContent !== text)
		el.textContent = text;
}

export function page_set_html(el: HTMLElement, html: string): void
{
	const marked = el as t_html_el;

	if (marked[LAST_HTML] === html)
		return;
	marked[LAST_HTML] = html;
	el.innerHTML = html;
}
