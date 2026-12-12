// ui/view: the user's view choices and their persistence.
import type { t_view_view } from "../../shared/ui_context.ts";
import { TONE_SMOOTH } from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";
import type { t_store } from "../../lib/index.ts";

export type t_view = t_view_view &
{
	set_nerd_level: (n: number) => void;
	next_nerd_level: () => void;
	set_depth: (id: string, d: number) => void;
	reset_depths: () => void;
	set_paused: (on: boolean) => void;
	toggle_tilt: () => void;
	/* how much tone and balance smooth: a name of TONE_SMOOTH (saved) */
	tone_smooth: () => string;
	set_tone_smooth: (name: string) => void;
	/* the spectrogram's bands aligned in time (saved; off by default) */
	spec_align: () => boolean;
	set_spec_align: (on: boolean) => void;
	set_radar_map: (on: boolean) => void;
	/* read tilt, gain, smoothing and alignment from the store again (another
	 * window changed them, ui/look) */
	reload_look: () => void;
	add_spec_gain_db: (d: number) => void;
	shift_offset_ms: (d: number) => void;
	set_fps: (n: number) => void;
	/* index into the shown modules, -1 = none */
	focus: () => number;
	set_focus: (i: number) => void;
	help_on: () => boolean;
	toggle_help: () => void;
	close_help: () => void;
	/* the first-run tip was shown: saved, so it is shown once ever */
	hint_seen: () => boolean;
	mark_hint_seen: () => void;
};

type t_view_state =
{
	nerd: 0 | 1 | 2;
	depth: Record<string, number>;
	paused: boolean;
	tilt: boolean;
	smooth: string;
	align: boolean;
	radar_map: boolean;
	gain: number;
	offset: number;
	fps: number;
	focus: number;
	help: boolean;
};

/* modules that have no deeper face than the glance */
const FLAT_IDS = ["radar", "track", "chain"];

export function view_max_depth(id: string): number
{
	if (FLAT_IDS.includes(id))
		return 0;
	return 2;
}

/* a smoothing name of TONE_SMOOTH; anything else is the first, the default */
function view_smooth_of(name: string | null): string
{
	const row = TONE_SMOOTH.find(([n]) => n === name) ?? TONE_SMOOTH[0];

	return row[0];
}

/* a stored number; garbage or missing reads as 0 */
function view_read_number(store: t_store, key: string): number
{
	return Number(store.get(key) ?? 0) || 0;
}

function view_nerd_of(n: number): 0 | 1 | 2
{
	const c = lib_clamp(n, 0, 2);

	if (c >= 2)
		return 2;
	if (c >= 1)
		return 1;
	return 0;
}

export function view_create(store: t_store): t_view
{
	/* 1. read what was saved */
	const s: t_view_state =
	{
		nerd: view_nerd_of(view_read_number(store, "nerd")),
		depth: {},
		paused: false,
		tilt: store.get("tilt") !== "0",
		smooth: view_smooth_of(store.get("smooth")),
		align: store.get("align") === "on",
		radar_map: store.get("radar.map") === "on",
		gain: view_read_number(store, "gain"),
		offset: view_read_number(store, "offset"),
		fps: 0,
		focus: -1,
		help: false,
	};

	/* 2. the reads and the requests; six values are saved */
	return {
		nerd_level: () => s.nerd,
		depth: (id) => s.depth[id] ?? 0,
		paused: () => s.paused,
		tilt: () => s.tilt,
		tone_smooth: () => s.smooth,
		spec_align: () => s.align,
		radar_map: () => s.radar_map,
		spec_gain_db: () => s.gain,
		offset_ms: () => s.offset,
		fps: () => s.fps,
		focus: () => s.focus,
		help_on: () => s.help,
		set_nerd_level: (n) =>
		{
			s.nerd = view_nerd_of(n);
			store.set("nerd", String(s.nerd));
		},
		next_nerd_level: () =>
		{
			s.nerd = view_nerd_of((s.nerd + 1) % 3);
			store.set("nerd", String(s.nerd));
		},
		set_depth: (id, d) =>
		{
			s.depth[id] = lib_clamp(d, 0, view_max_depth(id));
		},
		reset_depths: () =>
		{
			s.depth = {};
		},
		set_paused: (on) =>
		{
			s.paused = on;
		},
		toggle_tilt: () =>
		{
			s.tilt = !s.tilt;
			store.set("tilt", s.tilt ? "1" : "0");
		},
		reload_look: () =>
		{
			s.tilt = store.get("tilt") !== "0";
			s.gain = view_read_number(store, "gain");
			s.smooth = view_smooth_of(store.get("smooth"));
			s.align = store.get("align") === "on";
		},
		set_tone_smooth: (name) =>
		{
			s.smooth = view_smooth_of(name);
			store.set("smooth", s.smooth);
		},
		set_spec_align: (on) =>
		{
			s.align = on;
			store.set("align", on ? "on" : "off");
		},
		set_radar_map: (on) =>
		{
			s.radar_map = on;
			store.set("radar.map", on ? "on" : "off");
		},
		add_spec_gain_db: (d) =>
		{
			s.gain += d;
			store.set("gain", String(s.gain));
		},
		shift_offset_ms: (d) =>
		{
			s.offset += d;
			store.set("offset", String(s.offset));
		},
		set_fps: (n) =>
		{
			s.fps = n;
		},
		set_focus: (i) =>
		{
			s.focus = i;
		},
		toggle_help: () =>
		{
			s.help = !s.help;
		},
		close_help: () =>
		{
			s.help = false;
		},
		hint_seen: () => store.get("hint") === "1",
		mark_hint_seen: () =>
		{
			store.set("hint", "1");
		},
	};
}
