// ui/hover: the hover tooltip and the pointer-to-readout dispatch.
// Moved from hud.ts lines 1415-1435, 1553-1559. Contract: CONTRACT.md.

export type t_hover_deps =
{
	tip: HTMLElement;
	/* the elements whose pointer is watched: #main and #lane */
	areas: HTMLElement[];
	/* module id ("spec", "radar", "lane", "loud", ...) to its hover text */
	readouts: Record<string, (x: number, y: number) => string>;
	canvas_of: (id: string, module_el: HTMLElement) => HTMLCanvasElement | null;
	dpr: () => number;
};

export type t_hover =
{
	show: (text: string, x: number, y: number) => void;
	hide: () => void;
	visible: () => boolean;
	refresh: () => void;
};

export function hover_create(deps: t_hover_deps): t_hover
{
	throw new Error("not built yet");
}
