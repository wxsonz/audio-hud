// ui/layout: the glide. Every change of place or size animates from where the
// module was (FLIP: measure, change, measure, play the difference back to
// nothing). A transform only: the compositor moves it, no canvas redraws.
export const GLIDE_MS = 180;

/* a module's box before a change; zero size when it was hidden */
export type t_box = { l: number; t: number; w: number; h: number };

export function glide_box(el: HTMLElement): t_box
{
	const r = el.getBoundingClientRect();

	return { l: r.left, t: r.top, w: r.width, h: r.height };
}

/* the boxes of `els`, before a change */
export function glide_measure(
	els: readonly HTMLElement[]): Map<HTMLElement, t_box>
{
	return new Map(els.map((el) => [el, glide_box(el)]));
}

/*
 * `el` was at `from` and is now where it is: play it from there. One that
 * was hidden fades in; one that did not move is left alone.
 */
export function glide_from(el: HTMLElement, from: t_box): void
{
	/* 1. where it is now; nothing to play when it does not show */
	const to = glide_box(el);

	if (to.w < 1 || to.h < 1)
		return;
	const opts = { duration: GLIDE_MS, easing: "cubic-bezier(.2,.8,.2,1)" };

	/* 2. it was hidden: fade in */
	if (from.w < 1 || from.h < 1)
	{
		el.animate([{ opacity: 0 }, { opacity: 1 }], opts);
		return;
	}

	/* 3. moved or resized: from the old box to none */
	const dx = from.l - to.l;
	const dy = from.t - to.t;
	const sx = from.w / to.w;
	const sy = from.h / to.h;
	const still = Math.abs(dx) < 1 && Math.abs(dy) < 1
		&& Math.abs(from.w - to.w) < 1 && Math.abs(from.h - to.h) < 1;

	if (still)
		return;
	el.animate([
		{
			transformOrigin: "0 0",
			transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
		},
		{ transformOrigin: "0 0", transform: "none" },
	], opts);
}

/* every measured module plays from its old box, except `held` */
export function glide_play(
	before: Map<HTMLElement, t_box>, held: HTMLElement | null): void
{
	for (const [el, from] of before)
	{
		if (el !== held)
			glide_from(el, from);
	}
}
