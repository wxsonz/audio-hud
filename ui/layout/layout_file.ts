// ui/layout: the defaults, the sanitising of a saved layout, the reading of the
// layout file and the body of its save.
import type
{
	t_grid_cell, t_layout, t_layout_file, t_slot, t_sources,
} from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";
import { grid_valid } from "./layout_grid.ts";
import type { t_cells } from "./layout_grid.ts";
import
{
	LAYOUT_SPECS, LINES_MAX, MODULE_IDS, SLOT_W_MAX, SLOT_W_MIN,
} from "./layout_defs.ts";

/* what the layout owner keeps: the four layouts and the active index */
export type t_layout_state =
{
	layouts: t_layout[];
	cur: number;
};

/* ids: space separated; the nerd ids come last and show in nerd mode only */
export function layout_make_slots(ids: string, nerd_ids = ""): t_slot[]
{
	const plain = ids.split(" ").map((id) => ({ id, w: 1 }));
	const nerd = nerd_ids.split(" ").filter(Boolean)
		.map((id) => ({ id, w: 1, nerd: true }));

	return [...plain, ...nerd];
}

export function layout_defaults(): t_layout[]
{
	return LAYOUT_SPECS.map((spec) => (
	{
		name: spec.name,
		slots: layout_make_slots(spec.ids, spec.nerd_ids),
	}));
}

export function layout_state_create(): t_layout_state
{
	return { layouts: layout_defaults(), cur: 0 };
}

function record_of(raw: unknown): Record<string, unknown>
{
	if (typeof raw !== "object" || raw === null)
		return {};
	return raw as Record<string, unknown>;
}

/* one saved slot, or null when its id is unknown or already taken */
function slot_of(item: unknown, seen: Set<string>): t_slot | null
{
	const x = record_of(item);

	if (typeof x.id !== "string" || !MODULE_IDS.includes(x.id))
		return null;
	if (seen.has(x.id))
		return null;
	seen.add(x.id);
	const w = lib_clamp(Number(x.w) || 1, SLOT_W_MIN, SLOT_W_MAX);

	if (x.nerd)
		return { id: x.id, w, nerd: true };
	return { id: x.id, w };
}

/* a saved cell when it is four numbers; grid_valid checks the rest */
function cell_of(raw: unknown): t_grid_cell | null
{
	const c = record_of(raw);
	const out = {
		x: Number(c.x), y: Number(c.y), w: Number(c.w), h: Number(c.h),
	};

	return Object.values(out).every(Number.isFinite) ? out : null;
}

/* junk in, a safe layout out: the first of each known id, widths 0.3..4;
	`vertical` only when a boolean (absent = auto), `lines` only when a
	whole 2..4; cells only when every slot has one and they tile the board */
export function layout_sanitize(raw: unknown, i: number): t_layout
{
	/* 1. the saved fields, and the default this index falls back to */
	const rec = record_of(raw);
	const def: t_layout | undefined = layout_defaults()[i];
	const seen = new Set<string>();
	const list: unknown[] = Array.isArray(rec.slots) ? rec.slots : [];
	const slots: t_slot[] = [];

	/* 2. keep the slots that are valid, and their cells (all or none) */
	const cells: t_cells = {};

	for (const item of list)
	{
		const slot = slot_of(item, seen);

		if (!slot)
			continue;
		slots.push(slot);
		const cell = cell_of(record_of(item).cell);

		if (cell)
			cells[slot.id] = cell;
	}
	if (slots.length && slots.every((sl) => cells[sl.id])
		&& grid_valid(cells))
	{
		for (const sl of slots)
			sl.cell = cells[sl.id];
	}

	/* 3. an empty layout takes the default's slots, or just the spectrogram */
	const name = String(rec.name ?? def?.name ?? `layout ${i + 1}`);
	const out: t_layout = { name, slots };

	if (!slots.length)
		out.slots = def?.slots ?? layout_make_slots("spec");

	/* 4. the direction and the lines, only when not the default */
	if (typeof rec.vertical === "boolean")
		out.vertical = rec.vertical;
	const lines = Number(rec.lines);

	if (Number.isInteger(lines) && lines >= 2 && lines <= LINES_MAX)
		out.lines = lines;
	return out;
}

/* the sources of a file, or undefined when they are not usable */
function sources_of(raw: unknown): t_sources | undefined
{
	const x = record_of(raw);

	if (x.mode !== "only" && x.mode !== "except")
		return undefined;
	if (!Array.isArray(x.apps) || !x.apps.length)
		return undefined;
	return { mode: x.mode, apps: x.apps.map((a) => String(a).toLowerCase()) };
}

/*
 * Take a reply of GET /layout into the state. A file with a `layouts` array
 * replaces the four layouts (a missing or junk one falls back to its default)
 * and sets the index. Returns the file as the page may use it, or null when
 * the reply is not an object.
 */
export function layout_read(
	state: t_layout_state, reply: unknown): t_layout_file | null
{
	/* 1. only an object is a layout file */
	if (typeof reply !== "object" || reply === null)
		return null;
	const file = reply as Record<string, unknown>;

	/* 2. the layouts and the index, when the file has them */
	if (Array.isArray(file.layouts))
	{
		const saved: unknown[] = file.layouts;

		state.layouts = layout_defaults().map((def, i) =>
			(saved[i] ? layout_sanitize(saved[i], i) : def));
		state.cur = lib_clamp(
			Number(file.cur) || 0, 0, state.layouts.length - 1);
	}

	/* 3. the sources, when usable */
	const sources = sources_of(file.sources);

	if (sources)
		return { cur: state.cur, layouts: state.layouts, sources };
	return { cur: state.cur, layouts: state.layouts };
}
