// ui/feed: messages from the worker in, latest values and eased copies out.
import { RADAR_BANDS, ROWS } from "../../shared/index.ts";
import type
{
	t_cols, t_dsp_load, t_from_worker, t_lane, t_stats, t_tempo_view,
} from "../../shared/index.ts";
import type
{
	t_ee_curve, t_feed_view, t_stream_state,
} from "../../shared/ui_context.ts";
import { lib_is_finite } from "../../lib/index.ts";
import { feed_marks } from "./feed_marks.ts";
import { glide_create, glide_step } from "./feed_glide.ts";
import type { t_glide_flags, t_glide_state } from "./feed_glide.ts";

/* loudness history: 100 ms steps (20 s) */
const HIST = 200;
const ODF_KEEP = 1024;

export type t_feed_deps =
{
	now_ms: () => number;
	mark: (ids: string[]) => void;
	on_cols: (cols: t_cols) => void;
	on_lane: (points: t_lane[]) => void;
	on_stats: (s: t_stats) => void;
};

export type t_feed = t_feed_view &
{
	on_message: (msg: t_from_worker) => void;
	glide_step: (dt_s: number) => t_glide_flags;
	/* false: tone and balance are drawn as they come, without the glide */
	set_tone_glide: (on: boolean) => void;
	set_offset_ms: (ms: number) => void;
	clear_ee: () => void;
};

type t_tempo = t_tempo_view & { t: string };

/* the latest of everything the worker sent */
type t_feed_state =
{
	stats: t_stats | null;
	dsp_load: t_dsp_load;
	tempo: t_tempo | null;
	beat_wall: number;
	bar_wall: number;
	bar_ms: number;
	offset_ms: number;
	radar: { x: Float32Array; y: Float32Array; lev: Float32Array };
	long_term: Float32Array;
	odf: { values: Float32Array; count: number };
	hist: { m: Float64Array; s: Float64Array; p: Float64Array; count: number };
	ee: t_ee_curve | null;
	status: t_stream_state;
	glide: t_glide_state;
	tone_glides: boolean;
};

function feed_state_create(): t_feed_state
{
	/* 1. nothing received yet: the values tiles draw before data arrives */
	return {
		stats: null,
		dsp_load: { load: 0, dspMs: 0, heard: null },
		tempo: null,
		beat_wall: NaN,
		bar_wall: NaN,
		bar_ms: NaN,
		offset_ms: 0,
		radar: {
			x: new Float32Array(RADAR_BANDS),
			y: new Float32Array(RADAR_BANDS),
			lev: new Float32Array(RADAR_BANDS).fill(-120),
		},
		long_term: new Float32Array(ROWS).fill(-300),
		odf: { values: new Float32Array(ODF_KEEP), count: 0 },
		hist: {
			m: new Float64Array(HIST).fill(-Infinity),
			s: new Float64Array(HIST).fill(-Infinity),
			p: new Float64Array(HIST).fill(-Infinity),
			count: 0,
		},
		ee: null,
		status: {
			track: "connecting…", heard: "off", tap: "", sink: "", desc: "",
		},
		glide: glide_create(),
		tone_glides: true,
	};
}

/* the onset function ring: the newest value is at (count - 1) % length */
function feed_push_odf(f: t_feed_state, values: Float32Array): void
{
	for (const v of values)
		f.odf.values[f.odf.count++ % ODF_KEEP] = v;
}

function feed_push_lane(f: t_feed_state, points: t_lane[]): void
{
	for (const l of points)
	{
		const at = f.hist.count++ % HIST;

		f.hist.m[at] = l.m;
		f.hist.s[at] = l.s;
		f.hist.p[at] = l.p;
	}
}

function feed_set_stats(
	f: t_feed_state, msg: Extract<t_from_worker, { t: "stats" }>,
	now_ms: number): void
{
	f.stats = msg.s;
	f.dsp_load = msg.x;
	if (msg.lt)
		f.long_term.set(msg.lt);
	if (msg.s.neck)
	{
		f.bar_wall = now_ms - msg.s.neck.sinceBar * 1000 + f.offset_ms;
		f.bar_ms = msg.s.neck.barS * 1000;
	}
}

function feed_set_status(
	f: t_feed_state, msg: Extract<t_from_worker, { t: "status" }>): void
{
	if (msg.which === "heard")
	{
		f.status.heard = msg.state;
		return;
	}
	f.status.track = msg.state;
	if (msg.state !== "live")
		return;
	/* the tap stays as it was when the server names none */
	f.status.tap = msg.tap ?? f.status.tap;
	f.status.sink = msg.sink ?? "";
	f.status.desc = msg.desc ?? "";
}

/* store one message, forward cols and lane, and say what became dirty */
function feed_receive(
	f: t_feed_state, deps: t_feed_deps, msg: t_from_worker): void
{
	/* 1. store the message (cols and lane go on to their owners) */
	switch (msg.t)
	{
	case "cols":
		deps.on_cols(msg);
		break;
	case "lane":
		feed_push_lane(f, msg.v);
		deps.on_lane(msg.v);
		break;
	case "radar":
		f.radar.x.set(msg.x);
		f.radar.y.set(msg.y);
		f.radar.lev.set(msg.lev);
		break;
	case "odf":
		feed_push_odf(f, msg.v);
		break;
	case "stats":
		feed_set_stats(f, msg, deps.now_ms());
		deps.on_stats(msg.s);
		break;
	case "tempo":
		f.tempo = msg;
		f.beat_wall = NaN;
		if (lib_is_finite(msg.sinceBeat))
			f.beat_wall = deps.now_ms() - msg.sinceBeat * 1000 + f.offset_ms;
		break;
	case "ee":
		f.ee = { h: msg.h, coh: msg.coh, delayMs: msg.delayMs };
		break;
	case "status":
		feed_set_status(f, msg);
		break;
	}

	/* 2. mark the canvases that read it */
	deps.mark(feed_marks(msg.t));
}

export function feed_create(deps: t_feed_deps): t_feed
{
	const f = feed_state_create();

	/* 1. the offset moves the clocks already stored */
	const set_offset_ms = (ms: number): void =>
	{
		const delta = ms - f.offset_ms;

		f.offset_ms = ms;
		f.beat_wall += delta;
		f.bar_wall += delta;
	};

	/* 2. the view and the requests */
	return {
		stats: () => f.stats,
		dsp_load: () => f.dsp_load,
		tempo: () => f.tempo,
		beat_wall_ms: () => f.beat_wall,
		bar_wall_ms: () => f.bar_wall,
		bar_ms: () => f.bar_ms,
		radar: () => f.radar,
		radar_display: () => f.glide.radar,
		long_term_db: () => f.long_term,
		long_term_display: () => f.glide.long_term,
		balance_display: () => f.glide.balance,
		tone_display: () => f.glide.tone,
		odf: () => f.odf,
		loudness_history: () => f.hist,
		ee_curve: () => f.ee,
		stream_status: () => f.status,
		on_message: (msg) => feed_receive(f, deps, msg),
		glide_step: (dt_s) => glide_step(
			f.glide,
			{ long_term: f.long_term, radar: f.radar, stats: f.stats },
			dt_s, f.tone_glides),
		set_tone_glide: (on) =>
		{
			f.tone_glides = on;
		},
		set_offset_ms,
		clear_ee: () =>
		{
			f.ee = null;
		},
	};
}
