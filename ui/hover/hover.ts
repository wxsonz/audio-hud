// ui/hover: the tooltip. Watches the pointer over the module canvases and the
// lane, asks the module under it for its text and places the tooltip near it.

export type t_hover_deps =
{
	tip: HTMLElement;
	/* the elements whose pointer is watched: #main and #lane */
	areas: HTMLElement[];
	/* module id ("spec", "radar", "lane", "loud", ...) to its hover text */
	readouts: Record<string, (x: number, y: number) => string>;
	canvas_of: (id: string, module_el: HTMLElement) => HTMLCanvasElement | null;
	dpr: () => number;
	/* the window's inner size, passed in so tests can fake it */
	viewport: () => { w: number; h: number };
};

export type t_hover =
{
	show: (text: string, x: number, y: number) => void;
	hide: () => void;
	visible: () => boolean;
	refresh: () => void;
	/* while a module is arranged, the pointer asks nothing (a tip stays) */
	pause: (on: boolean) => void;
};

/* the last pointer seen: its position and the .mod or #lane under it */
type t_pointer = { x: number; y: number; el: HTMLElement | null };

/* whether the tooltip is up, who put it there (the pointer's readout, or a
 * tip of the controls), and the pointer it was last asked for */
type t_hover_state =
	{
		visible: boolean; from: "pointer" | "tip"; last: t_pointer;
		paused: boolean;
	};

export function hover_create(deps: t_hover_deps): t_hover
{
	/* 1. the state starts hidden, with the pointer nowhere */
	const state: t_hover_state =
	{
		visible: false,
		from: "pointer",
		last: { x: 0, y: 0, el: null },
		paused: false,
	};

	/* 2. the areas: a move asks the module under the pointer, a leave hides */
	for (const area of deps.areas)
	{
		area.addEventListener("mousemove", (e: MouseEvent) =>
		{
			if (!state.paused)
				hover_on_move(deps, state, e);
		});
		area.addEventListener("mouseleave", () =>
		{
			if (!state.paused)
				hover_hide(deps, state);
		});
	}

	/* 3. the view handed out: the same state behind five names */
	return {
		show: (text, x, y) =>
		{
			state.from = "tip";
			hover_show(deps, state, text, { x, y });
		},
		hide: () => hover_hide(deps, state),
		visible: () => state.visible,
		pause: (on) =>
		{
			state.paused = on;
		},
		/* new data re-asks the pointer's module; a controls tip stays */
		refresh: () =>
		{
			if (state.visible && state.from === "pointer" && !state.paused)
				hover_at(deps, state, state.last);
		},
	};
}

/* the pointer moved over an area: remember it, then ask about it */
function hover_on_move(
	deps: t_hover_deps, state: t_hover_state, e: MouseEvent): void
{
	state.from = "pointer";
	state.last =
	{
		x: e.clientX,
		y: e.clientY,
		el: (e.target as HTMLElement).closest<HTMLElement>(".mod, #lane"),
	};
	hover_at(deps, state, state.last);
}

/* the text the module under the pointer gives, shown near the pointer */
function hover_at(
	deps: t_hover_deps, state: t_hover_state, p: t_pointer): void
{
	/* 1. nothing under the pointer: no tooltip */
	if (!p.el)
	{
		hover_hide(deps, state);
		return;
	}

	/* 2. the module id: #lane, or the data-m of a .mod */
	const id = p.el.id === "lane" ? "lane" : (p.el.dataset.m ?? "");

	/* 3. the module's canvas gives the device pixels of the pointer */
	const cv = deps.canvas_of(id, p.el);
	if (!cv)
	{
		hover_hide(deps, state);
		return;
	}
	const r = cv.getBoundingClientRect();
	const x = Math.floor((p.x - r.left) * deps.dpr());
	const y = Math.floor((p.y - r.top) * deps.dpr());

	/* 4. the module answers; an id with no readout has no text */
	const ask = deps.readouts[id];
	const text = ask ? ask(x, y) : "";
	hover_show(deps, state, text, { x: p.x, y: p.y });
}

/* show the text near the pointer, or hide when there is none */
function hover_show(
	deps: t_hover_deps, state: t_hover_state,
	text: string, at: { x: number; y: number }): void
{
	/* 1. an empty text is no tooltip */
	if (!text)
	{
		hover_hide(deps, state);
		return;
	}

	/* 2. show the text first: its size is what places it */
	deps.tip.textContent = text;
	deps.tip.style.display = "block";
	state.visible = true;
	const w = deps.tip.offsetWidth;
	const h = deps.tip.offsetHeight;

	/* 3. 14 px right and above the pointer; flip left or below at the edges */
	const vp = deps.viewport();
	let x = at.x + 14;
	let y = at.y - h - 6;
	if (x + w > vp.w - 4)
		x = at.x - w - 14;
	if (y < 2)
		y = Math.min(vp.h - h - 2, at.y + 16);

	/* 4. never off the top-left */
	deps.tip.style.left = `${Math.max(2, x)}px`;
	deps.tip.style.top = `${Math.max(2, y)}px`;
}

/* hide the tooltip and forget that it is up */
function hover_hide(deps: t_hover_deps, state: t_hover_state): void
{
	deps.tip.style.display = "none";
	state.visible = false;
}
