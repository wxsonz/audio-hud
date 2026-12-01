// ui/layout: the edits of the slots of one layout. Each returns whether it
// changed anything, so the caller runs on_change only then.
// Moved from hud.ts lines 1657-1672, 1695-1708, 1934-1949.
import type { t_slot } from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";
import { SLOT_W_MAX, SLOT_W_MIN } from "./layout_defs.ts";

/* H / L: the focused slot trades places with the visible neighbour */
export function edit_swap_visible(
	slots: t_slot[], vis: string[], focus: number, dir: number): boolean
{
	const id = vis[focus];
	const other = vis[focus + dir];

	if (!id || !other)
		return false;
	const a = slots.findIndex((x) => x.id === id);
	const b = slots.findIndex((x) => x.id === other);

	[slots[a], slots[b]] = [slots[b], slots[a]];
	return true;
}

/* drag and drop: put `id` before or after `target` */
export function edit_move_slot(
	slots: t_slot[], id: string, target: string, after: boolean): boolean
{
	const i = slots.findIndex((x) => x.id === id);

	if (i < 0 || id === target)
		return false;
	const [slot] = slots.splice(i, 1);
	const j = slots.findIndex((x) => x.id === target);
	let at = slots.length;

	if (j >= 0)
		at = after ? j + 1 : j;
	slots.splice(at, 0, slot);
	return true;
}

/*
 * swap: slot `at` shows `id` (a slot that had it gets the old id).
 * add: `id` goes in after slot `at` (an old copy of it is removed).
 */
export function edit_choose(
	slots: t_slot[], mode: "swap" | "add", at: number, id: string): void
{
	/* 1. where the id is shown now */
	const ex = slots.findIndex((x) => x.id === id);

	/* 2. swap: trade ids with the slot that has it */
	if (mode === "swap" && slots[at])
	{
		if (ex >= 0 && ex !== at)
			slots[ex].id = slots[at].id;
		slots[at].id = id;
		return;
	}
	if (mode !== "add")
		return;

	/* 3. add: drop the old copy, insert after the focus */
	let pos = Math.min(at + 1, slots.length);

	if (ex >= 0)
	{
		slots.splice(ex, 1);
		if (ex < pos)
			pos--;
	}
	slots.splice(pos, 0, { id, w: 1 });
}

/* x: drop slot i, but never the last one */
export function edit_remove(slots: t_slot[], i: number): boolean
{
	if (i < 0 || slots.length <= 1)
		return false;
	slots.splice(i, 1);
	return true;
}

/* < >: the width factor times `factor`, kept in 0.3..4 */
export function edit_scale(
	slots: t_slot[], i: number, factor: number): boolean
{
	const slot = slots[i];

	if (!slot)
		return false;
	slot.w = lib_clamp(+(slot.w * factor).toFixed(3), SLOT_W_MIN, SLOT_W_MAX);
	return true;
}

/* o: this slot shows in nerd mode only, or always */
export function edit_toggle_nerd(slots: t_slot[], i: number): boolean
{
	const slot = slots[i];

	if (!slot)
		return false;
	if (slot.nerd)
		delete slot.nerd;
	else
		slot.nerd = true;
	return true;
}
