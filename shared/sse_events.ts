// Server-sent events on GET /events: `event: <name>\ndata: <json>\n\n`.
// The server sends the latest of each on connect. FIELDS.md has the meanings.
import type { t_boot, t_look_event } from "./look_json.ts";

/* what the player (MPRIS or Windows media controls) is doing */
export type t_now =
{
	player?: string;
	/* Playing | Paused | Stopped */
	status?: string;
	trackid?: string;
	title?: string;
	artist?: string;
	album?: string;
	/* seconds */
	length?: number;
	/* seconds, at the moment `at` */
	position?: number;
	/* ms since the epoch when the server read `position` */
	at?: number;
	art?: string;
};

export type t_chain_stream =
{
	app: string;
	format: string;
	rate: number;
	channels: number;
	volumePct: number | null;
	/* dB, null when unknown or muted */
	volumeDb: number | null;
	corked: boolean;
	sink: string | null;
	/* other apps mixed into the same sink */
	others: string[];
};

export type t_chain_app =
{
	app: string;
	node: string;
	corked: boolean;
	volumeDb: number | null;
	pid?: number;
};

export type t_chain_graph =
{
	rate: number;
	quantum: number;
	defaultQuantum: number;
	allowedRates: number[];
};

export type t_chain_sink =
{
	name: string;
	desc: string;
	format: string;
	rate: number;
	latencyMs: number | null;
	xruns: number;
};

export type t_chain_plugin = { id: string; name: string; bypass: boolean };

/* state: off | bypassed | empty | all bypassed | active */
export type t_chain_ee =
{
	present: boolean;
	running: boolean;
	bypass: boolean | null;
	preset: string | null;
	plugins: t_chain_plugin[];
	source: string | null;
	active: boolean;
	state: string;
};

export type t_chain =
{
	stream: t_chain_stream | null;
	apps: t_chain_app[];
	/* null on Windows */
	graph: t_chain_graph | null;
	sink: t_chain_sink;
	ee: t_chain_ee;
};

/* is the HUD window on screen (KWin: its desktop is current, or Simple Grid) */
export type t_vis = { on: boolean };

/* the colour scheme files changed: fetch /theme again */
export type t_theme_changed = Record<string, never>;

/* a newer release on GitHub than this build: the page shows a link to it */
export type t_update_info =
{
	/* the release's version without the v, e.g. "1.2.0" */
	version: string;
	/* the releases page the link opens */
	url: string;
};

export type t_event_name =
	"boot" | "now" | "chain" | "vis" | "theme" | "update" | "look";

export type t_event_payload =
{
	now: t_now;
	chain: t_chain;
	vis: t_vis;
	theme: t_theme_changed;
	update: t_update_info;
	look: t_look_event;
	boot: t_boot;
};
