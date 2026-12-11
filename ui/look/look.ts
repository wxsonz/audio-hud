// ui/look: the look settings the windows of one place share (decisions 014,
// 015). The page's store, with its LOOK_KEYS sent to the server on change
// and taken back from the server's `look` event (every place's: this page
// reads its own).
import { LOOK_KEYS, LOOK_VALUE_MAX, PLACE_MAIN } from "../../shared/index.ts";
import type { t_look_file } from "../../shared/index.ts";
import type { t_store } from "../../lib/index.ts";

export type t_look_deps =
{
	/* the page's own store (localStorage): the look keys are kept there too,
		so a page opened without the server starts as it was */
	store: t_store;
	/* the place this window belongs to (already checked by the page) */
	place: string;
	/* PUT /look?place= with every look key this page has */
	put: (look: t_look_file) => void;
	/* settings came from another window: the owners read the store again */
	on_change: () => void;
};

export type t_look =
{
	/* the store the page's owners use: a write to a look key that changes
		its value is sent to the server */
	store: t_store;
	/* the SSE `look` event, its JSON text */
	receive: (json_text: string) => void;
	/* every look key this page has (to start a new place as a copy) */
	snapshot: () => t_look_file;
	/* the places the server knows, with main and this one, sorted */
	places: () => string[];
};

/* every look key this page has a value for */
function look_snapshot(store: t_store): t_look_file
{
	const out: t_look_file = {};

	for (const key of LOOK_KEYS)
	{
		const v = store.get(key);

		if (v !== null)
			out[key] = v;
	}
	return out;
}

/* a place's settings in the event: an object's look keys with short string
 * values; anything else reads as no settings (CODE-6: checked here) */
function look_clean(value: unknown): t_look_file
{
	/* 1. only an object holds settings */
	if (typeof value !== "object" || value === null)
		return {};
	/* 2. the known keys with a short string */
	const all = value as Record<string, unknown>;
	const out: t_look_file = {};

	for (const key of LOOK_KEYS)
	{
		const v = all[key];

		if (typeof v === "string" && v.length <= LOOK_VALUE_MAX)
			out[key] = v;
	}
	return out;
}

/* the event as an object of places, or null when it is not JSON or not an
 * object */
function look_parse(json_text: string): Record<string, unknown> | null
{
	try
	{
		const value: unknown = JSON.parse(json_text);

		if (typeof value !== "object" || value === null)
			return null;
		return value as Record<string, unknown>;
	}
	catch
	{
		return null;
	}
}

export function look_create(deps: t_look_deps): t_look
{
	const local = deps.store;
	/* the place names of the last event */
	const known: { places: string[] } = { places: [] };

	return {
		store: {
			get: (key) => local.get(key),
			set: (key, value) =>
			{
				/* 1. stored here first; 2. a look key that changed is sent */
				const before = local.get(key);

				local.set(key, value);
				if (LOOK_KEYS.includes(key) && before !== value)
					deps.put(look_snapshot(local));
			},
		},
		receive: (json_text) =>
		{
			/* 1. every place's settings; this page reads its own */
			const all = look_parse(json_text);

			if (all === null)
				return;
			known.places = Object.keys(all);
			/* 2. what differs is written here only (no send: no echo) */
			const look = look_clean(all[deps.place]);
			let changed = false;

			for (const [key, value] of Object.entries(look))
			{
				if (local.get(key) === value)
					continue;
				local.set(key, value);
				changed = true;
			}
			/* 3. the owners read their settings again */
			if (changed)
				deps.on_change();
			/* 4. what this page has and the place lacks fills the place in
			 * (the first page to connect seeds it; later ones adopt it) */
			const lacking: t_look_file = {};

			for (const [key, value] of Object.entries(look_snapshot(local)))
			{
				if (!(key in look))
					lacking[key] = value;
			}
			if (Object.keys(lacking).length > 0)
				deps.put(lacking);
		},
		snapshot: () => look_snapshot(local),
		places: () => [...new Set([PLACE_MAIN, deps.place, ...known.places])]
			.sort(),
	};
}
