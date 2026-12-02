// The per-track scope of the page: means while a track plays, the log post when
// it ends, the library and the last play of the track.
import { BAL } from "../../shared/index.ts";
import type
{
	t_lane_json, t_library_reply, t_now, t_stats, t_track_summary,
} from "../../shared/index.ts";
import { lib_is_finite } from "../../lib/index.ts";
import type
{
	t_playlog, t_playlog_ctx, t_playlog_deps, t_summary_input,
} from "./playlog_types.ts";

type t_track_info = { plays: number; last: t_track_summary | null };

/* the sum and count of the values added for one key */
type t_acc = [number, number];

type t_state =
{
	acc: Record<string, t_acc>;
	listened: number;
	played_at: number;
	track_id: string;
	info: t_track_info;
	library: t_library_reply;
	/* the medians of the balance bands of `library`, set with it */
	bal_medians: number[] | null;
	/* the tap of the last library asked for, "" before the first */
	asked_tap: string;
};

const LISTEN_STEP_S = 0.1;
const LISTEN_MIN_LEVEL_DB = -70;
const MEAN_MIN_LEVEL_DB = -60;
const LOG_MIN_LISTENED_S = 30;
const LIBRARY_MIN_VALUES = 5;

function is_record(v: unknown): v is Record<string, unknown>
{
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

/* a lane from the server: checked here, where it enters */
function lane_read(v: unknown): t_lane_json | null
{
	if (!is_record(v))
		return null;
	if (typeof v.res !== "number")
		return null;
	if (!Array.isArray(v.m) || !Array.isArray(v.lo))
		return null;
	if (!Array.isArray(v.mid) || !Array.isArray(v.hi))
		return null;
	return v as t_lane_json;
}

function library_read(v: unknown): t_library_reply | null
{
	if (!is_record(v))
		return null;
	if (typeof v.n !== "number" || !is_record(v.fields))
		return null;
	return v as t_library_reply;
}

function acc_add(state: t_state, key: string, v: number): void
{
	if (!lib_is_finite(v))
		return;
	const a = state.acc[key] ?? [0, 0];
	a[0] += v;
	a[1]++;
	state.acc[key] = a;
}

function acc_mean(acc: Record<string, t_acc>, key: string): number
{
	const a = acc[key];
	if (!a || !a[1])
		return NaN;
	return a[0] / a[1];
}

function means_of(acc: Record<string, t_acc>): Record<string, number>
{
	const out: Record<string, number> = {};
	for (const key of Object.keys(acc))
		out[key] = acc_mean(acc, key);
	return out;
}

/* a value of the means; NaN when the key has none */
function mean_at(means: Record<string, number>, key: string): number
{
	const v = means[key];
	if (v === undefined)
		return NaN;
	return v;
}

export function playlog_summary(input: t_summary_input): t_track_summary
{
	/* 1. the means and the end values */
	const { now, stats: s, means, ctx } = input;
	const m = (key: string): number => mean_at(means, key);
	/* 2. the balance bands */
	const bal: Record<string, number> = {};
	BAL.forEach((_, i) =>
	{
		bal[`bal${i}`] = m(`bal${i}`);
	});
	/* 3. the summary */
	return {
		trackid: now.trackid ?? "", title: now.title, artist: now.artist,
		album: now.album, length: now.length, played_at: input.played_at,
		listened: input.listened_s,
		I: s.I, LRA: s.LRA, TP: s.TPmax, SPK: s.SPKmax, Mmax: s.Mmax,
		Smax: s.Smax, PLR: s.PLR, PSR: m("PSR"), DR: s.DR,
		crest: m("crest"), bpm: s.bpm, bpmConf: s.bpmConf, swing: s.swing,
		onsetRate: m("onsetRate"), onsetPeak: s.onsetPeak,
		key: s.key, camelot: s.camelot, keyR: s.keyScore, tune: s.tune,
		centroid: m("centroid"), flatness: m("flatness"),
		slope: m("slope"), cutoff: s.cutoff, side: m("side"),
		corr: m("corr"), lowSide: m("lowSide"), low: m("low"),
		...bal, tap: ctx.tap, volComp: ctx.gain_db,
	};
}

/* the library's median per balance band, or null when none is finite */
function medians_of(library: t_library_reply): number[] | null
{
	const med = (a: number[] | undefined): number =>
	{
		if (!a || !a.length)
			return NaN;
		return a[Math.floor(a.length / 2)];
	};
	const v = BAL.map((_, b) => med(library.fields[`bal${b}`]));
	if (!v.some(lib_is_finite))
		return null;
	return v;
}

function percentile_of(
	library: t_library_reply, field: string, v: number): number
{
	/* 1. the values of the field */
	const a = library.fields[field];
	if (!a || a.length < LIBRARY_MIN_VALUES || !lib_is_finite(v))
		return NaN;
	/* 2. first index whose value is not below v: the count below v */
	let lo = 0;
	let hi = a.length;
	while (lo < hi)
	{
		const mid = (lo + hi) >> 1;
		if (a[mid] < v)
			lo = mid + 1;
		else
			hi = mid;
	}
	return lo / a.length;
}

/* B8: the plays of the current tap only. A new tap drops the old library
 * at once, so no percentile compares against another tap's plays */
async function library_fetch(
	deps: t_playlog_deps, state: t_state): Promise<void>
{
	/* 1. what we ask for; a new tap starts from an empty library */
	const tap = deps.tap();

	if (tap !== state.asked_tap)
	{
		state.asked_tap = tap;
		state.library = { n: 0, fields: {}, tap };
		state.bal_medians = null;
		deps.on_library();
	}
	try
	{
		/* 2. the reply, checked at the edge; a reply for an old tap is
		 * dropped (the new tap asked again) */
		const q = `tap=${encodeURIComponent(tap)}`;
		const lib = library_read(await deps.fetch_json(`/library?${q}`));
		if (!lib || state.asked_tap !== tap)
			return;
		/* 3. the library and what is worked out from it, then the page */
		state.library = { ...lib, tap };
		state.bal_medians = medians_of(lib);
		deps.on_library();
	}
	catch
	{
		/* keep the library we have */
	}
}

async function track_fetch(
	deps: t_playlog_deps, state: t_state, id: string): Promise<void>
{
	try
	{
		/* 1. the answer, for the current track only */
		const r = await deps.fetch_json(`/track?id=${encodeURIComponent(id)}`);
		if (state.track_id !== id || !is_record(r))
			return;
		/* 2. the last play */
		const plays = typeof r.plays === "number" ? r.plays : 0;
		const last = is_record(r.last) ? r.last : null;
		state.info = { plays, last: last as t_track_summary | null };
		/* 3. the lane it left */
		const lane = lane_read(r.lane);
		if (lane)
			deps.on_ghost(lane);
	}
	catch
	{
		/* a server without a database: keep what we have */
	}
}

function log_post(
	deps: t_playlog_deps, state: t_state, body: unknown): void
{
	const refresh = (): Promise<void> => library_fetch(deps, state);
	deps.post_json("/log", body).then(refresh, () => undefined);
}

function stats_add(state: t_state, s: t_stats, is_playing: boolean): void
{
	/* 1. time heard */
	if (is_playing && s.level > LISTEN_MIN_LEVEL_DB)
		state.listened += LISTEN_STEP_S;
	/* 2. the means, while sound is heard */
	if (!s.heard || s.level <= MEAN_MIN_LEVEL_DB)
		return;
	acc_add(state, "PSR", s.PSR);
	acc_add(state, "crest", s.crest);
	acc_add(state, "onsetRate", s.onsetRate);
	acc_add(state, "centroid", s.centroid);
	acc_add(state, "flatness", s.flatness);
	acc_add(state, "slope", s.slope);
	acc_add(state, "side", s.side);
	acc_add(state, "corr", s.corr);
	acc_add(state, "lowSide", s.lowSide);
	acc_add(state, "low", (s.bal[0] + s.bal[1]) / 2);
	s.bal.forEach((v, i) => acc_add(state, `bal${i}`, v));
}

export function playlog_create(deps: t_playlog_deps): t_playlog
{
	const state: t_state = {
		acc: {}, listened: 0, played_at: deps.now_ms(), track_id: "",
		info: { plays: 0, last: null }, library: { n: 0, fields: {} },
		bal_medians: null, asked_tap: "",
	};

	function on_track_change(
		previous: t_now | null, next: t_now, last: t_stats | null,
		ctx: t_playlog_ctx): void
	{
		/* 1. log the track that ended (the lane is read before it resets) */
		if (previous?.trackid && last?.heard
			&& state.listened >= LOG_MIN_LISTENED_S)
		{
			const summary = playlog_summary({
				now: previous, stats: last, means: means_of(state.acc),
				listened_s: state.listened, played_at: state.played_at, ctx,
			});
			log_post(deps, state, { summary, lane: deps.lane_json() });
		}
		/* 2. start the new scope */
		state.acc = {};
		state.listened = 0;
		state.played_at = deps.now_ms();
		state.track_id = next.trackid ?? "";
		state.info = { plays: 0, last: null };
		/* 3. ask for its last play */
		void track_fetch(deps, state, state.track_id);
	}

	return {
		library: () => state.library,
		track_info: () => state.info,
		mean: (key) => acc_mean(state.acc, key),
		percentile: (field, v) => percentile_of(state.library, field, v),
		balance_medians: () => state.bal_medians,
		on_stats: (s, is_playing) =>
		{
			/* the tap changed: that tap's library */
			if (deps.tap() !== state.asked_tap)
				void library_fetch(deps, state);
			stats_add(state, s, is_playing);
		},
		on_track_change,
		reset_means: () =>
		{
			state.acc = {};
		},
		refresh_library: () => library_fetch(deps, state),
	};
}
