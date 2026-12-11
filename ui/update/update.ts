// ui/update: the update note. The server says when a newer release exists
// (the SSE event `update`); the lane then shows a dim link, unless the user
// turned the check off in the menu. The setting lives in the page's store, and
// the page tells the server with POST /update. Pure: the store is passed in.
// Also the boot id (decision 015): a server that started again may run newer
// code, so the page asks to be reloaded.
import type { t_update_info } from "../../shared/index.ts";
import type { t_store } from "../../lib/index.ts";
import { format_escape } from "../format/index.ts";

/* the store key of the setting: "0" is off, anything else (or none) is on */
export const UPDATE_KEY = "update_check";

export type t_update_ui =
{
	/* the SSE `update` event, its JSON text */
	on_event: (json_text: string) => void;
	enabled: () => boolean;
	set_enabled: (on: boolean) => void;
	/* the lane's html: the link, or "" when off or nothing is newer */
	note: () => string;
	/* the SSE `boot` event, its JSON text: true when this is a server start
		other than the one the page first saw (the page reloads) */
	on_boot: (json_text: string) => boolean;
};

/* the event's JSON as an update, or null when it is not one */
export function update_info_of(json_text: string): t_update_info | null
{
	/* 1. the JSON, as an object or nothing */
	try
	{
		const v: unknown = JSON.parse(json_text);

		if (typeof v !== "object" || v === null)
			return null;
		/* 2. both fields as text, or it is not an update */
		const { version, url } = v as Record<string, unknown>;

		if (typeof version !== "string" || typeof url !== "string")
			return null;
		return { version, url };
	}
	catch
	{
		return null;
	}
}

/* the boot event's id, or null when it is not one */
export function update_boot_of(json_text: string): string | null
{
	/* 1. the JSON, as an object or nothing */
	try
	{
		const v: unknown = JSON.parse(json_text);

		if (typeof v !== "object" || v === null)
			return null;
		/* 2. a non-empty id as text, or it is not a boot */
		const { id } = v as Record<string, unknown>;

		return typeof id === "string" && id !== "" ? id : null;
	}
	catch
	{
		return null;
	}
}

/* the dim link the lane shows: opens the releases page in a new tab */
export function update_note_html(
	info: t_update_info | null, on: boolean): string
{
	if (!on || info === null)
		return "";
	return `<a class="upd" href="${format_escape(info.url)}" target="_blank"`
		+ ` rel="noopener">update v${format_escape(info.version)}</a>`;
}

export function update_create(store: t_store): t_update_ui
{
	/* 1. the newest update the server sent, if any; the first boot id */
	const state: { info: t_update_info | null; boot: string | null } =
		{ info: null, boot: null };
	const enabled = (): boolean => store.get(UPDATE_KEY) !== "0";

	/* 2. the functions the page uses */
	return {
		on_event: (json_text) =>
		{
			const info = update_info_of(json_text);

			if (info)
				state.info = info;
		},
		enabled,
		set_enabled: (on) => store.set(UPDATE_KEY, on ? "1" : "0"),
		note: () => update_note_html(state.info, enabled()),
		on_boot: (json_text) =>
		{
			/* 1. not a boot id: nothing to do */
			const id = update_boot_of(json_text);

			if (id === null)
				return false;
			/* 2. the first one is this page's server; another is a restart */
			if (state.boot === null)
				state.boot = id;
			return id !== state.boot;
		},
	};
}
