// ui/look: the look settings every window shares (decision 014). The page's
// store, with its LOOK_KEYS sent to the server on change and taken back from
// the server's `look` event.
import { LOOK_KEYS, LOOK_VALUE_MAX } from "../../shared/index.ts";
import type { t_look_file } from "../../shared/index.ts";
import type { t_store } from "../../lib/index.ts";

export type t_look_deps =
{
	/* the page's own store (localStorage): the look keys are kept there too,
		so a page opened without the server starts as it was */
	store: t_store;
	/* PUT /look with every look key this page has */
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

/* the event's settings: an object's look keys with short string values;
 * anything else reads as no settings (CODE-6: checked where it enters) */
function look_parse(json_text: string): t_look_file
{
	/* 1. parse; not JSON or not an object is nothing */
	let value: unknown = null;

	try
	{
		value = JSON.parse(json_text);
	}
	catch
	{
		return {};
	}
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

export function look_create(deps: t_look_deps): t_look
{
	const local = deps.store;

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
			/* 1. what differs is written here only (no send: no echo) */
			const look = look_parse(json_text);
			let changed = false;

			for (const [key, value] of Object.entries(look))
			{
				if (local.get(key) === value)
					continue;
				local.set(key, value);
				changed = true;
			}
			/* 2. the owners read their settings again */
			if (changed)
				deps.on_change();
		},
	};
}
