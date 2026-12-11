// Every HTTP route the server answers (FLOW-4: a table; FLOW-7: plain JSON).
// `owner` is the server folder whose handler answers it. server/main.ts must
// register exactly these; tests/server/main checks that.
import type
{
	t_library_reply, t_play_record, t_track_reply,
} from "./track_log.ts";
import type { t_layout_file } from "./layout_json.ts";
import type { t_look_file } from "./look_json.ts";

export type t_method = "GET" | "POST" | "PUT";

export type t_route =
{
	method: t_method;
	path: string;
	owner: string;
	/* what the route does, one line */
	does: string;
};

export const ROUTES: readonly t_route[] = [
	{
		method: "GET", path: "/", owner: "server/assets",
		does: "the page (ui/page/index.html)",
	},
	{
		method: "GET", path: "/ui/*", owner: "server/assets",
		does: "browser modules, types stripped",
	},
	{
		method: "GET", path: "/dsp/*", owner: "server/assets",
		does: "browser modules, types stripped",
	},
	{
		method: "GET", path: "/shared/*", owner: "server/assets",
		does: "browser modules, types stripped",
	},
	{
		method: "GET", path: "/lib/*", owner: "server/assets",
		does: "browser modules, types stripped",
	},
	{
		method: "GET", path: "/icon.svg", owner: "server/assets",
		does: "the app icon (data/icon.svg) for the page's favicon",
	},
	{
		method: "GET", path: "/theme", owner: "server/theme",
		does: "terminal scheme + app theme",
	},
	{
		method: "GET", path: "/pcm", owner: "server/capture",
		does: "raw f32 stereo 48 kHz stream of a tap",
	},
	{
		method: "GET", path: "/events", owner: "server/events",
		does: "SSE: now, chain, vis, theme, update",
	},
	{
		method: "POST", path: "/update", owner: "server/update",
		does: "the page's setting: {check: false} stops the update check",
	},
	{
		method: "POST", path: "/vis", owner: "server/kwin",
		does: "Simple Grid says its grid is up or down",
	},
	{
		method: "POST", path: "/log", owner: "server/tracklog",
		does: "append a finished play",
	},
	{
		method: "GET", path: "/track", owner: "server/tracklog",
		does: "last play of one track",
	},
	{
		method: "GET", path: "/library", owner: "server/tracklog",
		does: "sorted values of every logged field (?tap= one tap's plays)",
	},
	{
		method: "PUT", path: "/look", owner: "server/look",
		does: "the look of a place (?place=, merged; sent as look)",
	},
	{
		method: "GET", path: "/layout", owner: "server/layout",
		does: "the saved layouts of a place (?place=, main by default)",
	},
	{
		method: "PUT", path: "/layout", owner: "server/layout",
		does: "save the layouts of a place (?place=)",
	},
	{
		method: "POST", path: "/win", owner: "server/win",
		does: "Windows title bar commands (404 on Linux)",
	},
	{
		method: "GET", path: "/win", owner: "server/win",
		does: "probe: 200 on Windows, 404 on Linux",
	},
];

export type t_ok_reply = { ok: boolean };

/* GET /theme */
export type t_theme_reply =
{
	/* the terminal's scheme file as written by huewire / ghostty_colour_sync */
	ghostty: { schemes?: Record<string, Record<string, string>> } | null;
	/* data/theme.json */
	app: Record<string, string>;
};

export type t_request_bodies =
{
	"POST /log": t_play_record;
	"PUT /layout": t_layout_file;
	"PUT /look": t_look_file;
	"POST /update": t_update_setting;
};

/* POST /update: whether the server may ask GitHub for a newer release */
export type t_update_setting = { check: boolean };

export type t_reply_bodies =
{
	"GET /theme": t_theme_reply;
	"GET /layout": t_layout_file | Record<string, never>;
	"PUT /layout": t_ok_reply;
	"PUT /look": t_ok_reply;
	"POST /log": t_ok_reply;
	"GET /track": t_track_reply;
	"GET /library": t_library_reply;
	"POST /vis": t_ok_reply;
	"POST /update": t_ok_reply;
};

/* GET /pcm?tap=track|heard|<sink> | tap=apps&only=a,b | tap=apps&except=a */
export type t_pcm_headers =
{
	"x-tap": string;
	/* node name of the sink or capture node */
	"x-sink": string;
	/* description, URI-encoded with %20 left as a space */
	"x-sink-desc": string;
};
