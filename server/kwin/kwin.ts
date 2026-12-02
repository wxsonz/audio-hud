// server/kwin: is the HUD window on screen? Reads its desktop and minimised
// state from KWin, and takes Simple Grid's posts while a grid is up. Contract:
// CONTRACT.md.
import type { t_exec } from "../exec/index.ts";
import { exec_watch } from "../exec/index.ts";
import { http_json } from "../http/index.ts";
import type { t_reply, t_request, t_route_entry } from "../http/index.ts";

export type t_kwin_deps =
{
	exec: t_exec;
	publish: (name: "vis", json_text: string) => void;
};

export type t_kwin =
{
	recheck: () => void;
	route: () => t_route_entry;
	vis_json: () => string;
};

type t_kwin_state =
{
	exec: t_exec;
	publish: t_kwin_deps["publish"];
	/* the HUD window is on the current desktop and not minimised */
	hud_on_desk: boolean;
	/* the screens whose Simple Grid is up */
	grid_on: Set<string>;
	/* the vis text last published; an unchanged value is not sent again */
	last_vis: string;
	/* the KWin uuid of the HUD window, "" until it is found */
	hud_uuid: string;
	/* the check due after a desktop switch (debounced) */
	desk_timer: ReturnType<typeof setTimeout> | null;
	/* the end of the gdbus output that is not a whole line yet */
	desk_line: string;
};

/* one busctl call on KWin */
type t_kwin_call =
{
	path: string;
	iface: string;
	method: string;
	sig: string;
	args: string[];
};

/* the parts of a KWin window that the check reads */
type t_window =
{
	desktops: string[];
	minimized: boolean;
};

const KWIN_DEST = "org.kde.KWin";
/* screens with a grid up at once: more than any desk has (FLOW-3) */
const GRID_SCREENS_MAX = 16;
/* a screen name as KWin gives it (DP-1, HDMI-A-1, eDP-1) */
const SCREEN_NAME = /^[\x21-\x7e]{1,64}$/;
const HUD_CAPTION = "audio-hud";
const HUD_CLASS_PREFIX = "chrome-127.0.0.1";
const CURRENT_CHANGED = /currentChanged/;
const CALL_TIMEOUT_MS = 2000;
const DESK_DEBOUNCE_MS = 30;

function is_obj(v: unknown): v is Record<string, unknown>
{
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

function is_string(v: unknown): v is string
{
	return typeof v === "string";
}

/* a field of a JSON object, or undefined when v is not an object */
function field(v: unknown, key: string): unknown
{
	return is_obj(v) ? v[key] : undefined;
}

/* the value inside a busctl variant ({ type, data }) */
function variant_data(v: unknown): unknown
{
	return field(v, "data");
}

/* the first value of a busctl --json reply, or undefined for no answer */
function kwin_first(text: string): unknown
{
	/* 1. the reply is JSON with a data list; anything else is no answer */
	let reply: unknown;

	try
	{
		reply = JSON.parse(text);
	}
	catch
	{
		return undefined;
	}
	const data = field(reply, "data");

	return Array.isArray(data) ? data[0] : undefined;
}

/* one busctl call on KWin: the first value of its reply, or undefined */
async function kwin_call(st: t_kwin_state, call: t_kwin_call): Promise<unknown>
{
	const args = [
		"--user", "--json=short", "call", KWIN_DEST, call.path, call.iface,
		call.method, call.sig, ...call.args,
	];
	const text = await st.exec.run("busctl", args, CALL_TIMEOUT_MS);

	return kwin_first(text);
}

/* the id of the current desktop, or "" when KWin does not answer */
async function kwin_current_desk(st: t_kwin_state): Promise<string>
{
	const id = variant_data(await kwin_call(st, {
		path: "/VirtualDesktopManager",
		iface: "org.freedesktop.DBus.Properties",
		method: "Get",
		sig: "ss",
		args: ["org.kde.KWin.VirtualDesktopManager", "current"],
	}));

	return is_string(id) ? id : "";
}

/* the window fields the check reads, or null when it is not the HUD */
function kwin_window_read(v: unknown): t_window | null
{
	/* 1. only the Chrome window that runs the HUD counts */
	const cls = variant_data(field(v, "resourceClass"));

	if (!is_string(cls) || !cls.startsWith(HUD_CLASS_PREFIX))
		return null;
	/* 2. the desktops (an empty list means all of them) and minimised */
	const desks = variant_data(field(v, "desktops"));
	const minimized = variant_data(field(v, "minimized"));

	return {
		desktops: Array.isArray(desks) ? desks.filter(is_string) : [],
		minimized: minimized === true,
	};
}

/* the HUD window with this uuid, or null when it is gone or is not the HUD */
async function kwin_window_info(
	st: t_kwin_state, uuid: string): Promise<t_window | null>
{
	if (uuid === "")
		return null;
	const v = await kwin_call(st, {
		path: "/KWin",
		iface: "org.kde.KWin",
		method: "getWindowInfo",
		sig: "s",
		args: [uuid],
	});

	return kwin_window_read(v);
}

/* the uuids of the windows the runner matched; each reads "<n>_<uuid>" */
function kwin_match_uuids(v: unknown): string[]
{
	const rows: unknown[] = Array.isArray(v) ? v : [];

	return rows.flatMap((row) =>
	{
		const id: unknown = Array.isArray(row) ? row[0] : undefined;

		return is_string(id) ? [id.replace(/^\d+_/, "")] : [];
	});
}

/* the HUD window: the one we knew while it lasts, else a runner match */
async function kwin_find_hud(st: t_kwin_state): Promise<t_window | null>
{
	/* 1. the window we had, while it is still there */
	const known = await kwin_window_info(st, st.hud_uuid);

	if (known)
		return known;
	/* 2. find it again: the window runner lists windows by caption */
	st.hud_uuid = "";
	const matches = await kwin_call(st, {
		path: "/WindowsRunner",
		iface: "org.kde.krunner1",
		method: "Match",
		sig: "s",
		args: [HUD_CAPTION],
	});

	for (const uuid of kwin_match_uuids(matches))
	{
		const found = await kwin_window_info(st, uuid);

		if (found)
		{
			st.hud_uuid = uuid;
			return found;
		}
	}
	return null;
}

/* the vis value: on when the HUD is on this desktop or a grid is up */
function kwin_vis_json(st: t_kwin_state): string
{
	return JSON.stringify({ on: st.hud_on_desk || st.grid_on.size > 0 });
}

/* publish vis only when its text changed */
function kwin_push_vis(st: t_kwin_state): void
{
	const v = kwin_vis_json(st);

	if (v === st.last_vis)
		return;
	st.last_vis = v;
	st.publish("vis", v);
}

/* one check: no answer from KWin leaves the HUD visible (see kwin_start) */
async function kwin_check_desk(st: t_kwin_state): Promise<void>
{
	/* 1. the current desktop; no answer means KWin is not there */
	const cur = await kwin_current_desk(st);

	if (cur === "")
		return;
	/* 2. the window, and where it is */
	const w = await kwin_find_hud(st);

	if (!w)
		return;
	st.hud_on_desk = !w.minimized
		&& (w.desktops.length === 0 || w.desktops.includes(cur));
	kwin_push_vis(st);
}

/* a desktop switch: one check 30 ms later, however many switch lines came */
function kwin_schedule_desk(st: t_kwin_state): void
{
	if (st.desk_timer)
		clearTimeout(st.desk_timer);
	st.desk_timer = setTimeout(() =>
	{
		st.desk_timer = null;
		void kwin_check_desk(st);
	}, DESK_DEBOUNCE_MS);
}

/* gdbus output: each whole line that names currentChanged schedules a check */
function kwin_on_desk_text(st: t_kwin_state, chunk: string): void
{
	const lines = (st.desk_line + chunk).split("\n");

	st.desk_line = lines.pop() ?? "";
	if (lines.some((l) => CURRENT_CHANGED.test(l)))
		kwin_schedule_desk(st);
}

/* gdbus monitor of the desktops; exec_watch starts it again when it exits */
function kwin_watch_desk(st: t_kwin_state): void
{
	exec_watch(st.exec, {
		cmd: "gdbus",
		args: [
			"monitor", "--session", "--dest", KWIN_DEST,
			"--object-path", "/VirtualDesktopManager",
		],
		on_text: (chunk) => kwin_on_desk_text(st, chunk),
	});
}

/* POST /vis?grid=1|0&s=<screen>, from Simple Grid, one per monitor */
function kwin_post_vis(st: t_kwin_state, req: t_request): t_reply
{
	/* 1. record the screen's grid; a bad name or a screen past the limit
	 * is refused */
	const screen = req.query.get("s") ?? "";
	const up = req.query.get("grid") === "1";

	if (!SCREEN_NAME.test(screen)
		|| (up && !st.grid_on.has(screen)
			&& st.grid_on.size >= GRID_SCREENS_MAX))
		return http_json(400, { ok: false });
	if (up)
		st.grid_on.add(screen);
	else
		st.grid_on.delete(screen);
	/* 2. publish now; the last grid down also checks the desktop */
	kwin_push_vis(st);
	if (st.grid_on.size === 0)
		kwin_schedule_desk(st);
	return http_json(200, { ok: true });
}

function kwin_route(st: t_kwin_state): t_route_entry
{
	return {
		method: "POST",
		path: "/vis",
		handler: (req) => kwin_post_vis(st, req),
	};
}

export function kwin_start(deps: t_kwin_deps): t_kwin
{
	/* 1. the state: the HUD counts as on screen until KWin says otherwise */
	const st: t_kwin_state = {
		exec: deps.exec,
		publish: deps.publish,
		hud_on_desk: true,
		grid_on: new Set(),
		last_vis: "",
		hud_uuid: "",
		desk_timer: null,
		desk_line: "",
	};

	/* 2. watch the desktop switches, and check once now */
	kwin_watch_desk(st);
	void kwin_check_desk(st);
	/* 3. what the server uses: the check on connect, the route, the vis text */
	return {
		recheck: () => void kwin_check_desk(st),
		route: () => kwin_route(st),
		vis_json: () => kwin_vis_json(st),
	};
}
