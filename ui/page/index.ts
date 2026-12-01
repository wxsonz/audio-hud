// ui/page: the markup, the styles and one typed lookup of the page's
// elements.
// Moved from index.html and hud.ts lines 127-151, 133-135, 960-963. Contract:
// CONTRACT.md.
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
	parking: HTMLDivElement;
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
	win_controls: HTMLElement;
	spec_wrap: HTMLDivElement;
	spec: HTMLCanvasElement;
	spec_axis: HTMLCanvasElement;
	radar_wrap: HTMLDivElement;
	radar: HTMLCanvasElement;
	radar_bg: HTMLCanvasElement;
	tiles: Record<string, t_tile_dom>;
};

export function page_dom(doc: Document): t_dom
{
	throw new Error("not built yet");
}

export function page_set_tile(t: t_tile_dom, view: t_tile_view): void
{
	throw new Error("not built yet");
}

export function page_set_text(el: HTMLElement, text: string): void
{
	throw new Error("not built yet");
}

export function page_set_html(el: HTMLElement, html: string): void
{
	throw new Error("not built yet");
}
