// ui/lane: the track lane. The whole song by position in 0.5 s bins, the last
// play as a faint ghost, and the playhead. Moved from hud.ts (see CONTRACT.md).
import type { t_lane, t_lane_json } from "../../shared/index.ts";
import { lib_clamp } from "../../lib/index.ts";
import { format_mmss, format_num } from "../format/index.ts";
import type { t_lane_deps, t_lane_ui } from "./lane_types.ts";

/* seconds per bin */
const LANE_RES = 0.5;
/* points quieter than this are not heard and leave the bin empty */
const HEARD_DB = -70;
/* a track of unknown length gets this many seconds of bins */
const UNKNOWN_LENGTH_S = 600;

/* one value per bin; NaN = not heard */
type t_bins = {
	m: Float32Array;
	lo: Float32Array;
	mid: Float32Array;
	hi: Float32Array;
};

/* the values of one bin */
type t_bin = { m: number; lo: number; mid: number; hi: number };

/* a bin's values, and whether they come from the ghost of the last play */
type t_source = t_bin & { ghost: boolean };

/* what to paint in one column: the values and the alpha */
type t_column = t_bin & { alpha: number };

type t_frame = { data: Uint8ClampedArray; w: number; h: number };

type t_lane_state = {
	deps: t_lane_deps;
	bins: t_bins;
	ghost: t_bins | null;
};

export function lane_create(deps: t_lane_deps): t_lane_ui
{
	/* 1. before the first track there are no bins and no ghost */
	const state: t_lane_state = {
		deps,
		bins: lane_empty_bins(0),
		ghost: null,
	};

	return {
		id: "lane",
		speed: "slow",
		draw: () => lane_draw(state),
		readout: (x) => lane_readout(state, x),
		add_points: (points) => lane_add_points(state, points),
		start_track: (length_s) => lane_start_track(state, length_s),
		set_ghost: (lane) => lane_set_ghost(state, lane),
		to_json: () => lane_to_json(state),
	};
}

function lane_empty_bins(count: number): t_bins
{
	return {
		m: new Float32Array(count).fill(NaN),
		lo: new Float32Array(count).fill(NaN),
		mid: new Float32Array(count).fill(NaN),
		hi: new Float32Array(count).fill(NaN),
	};
}

function lane_bin_at(bins: t_bins, i: number): t_bin
{
	return {
		m: bins.m[i],
		lo: bins.lo[i],
		mid: bins.mid[i],
		hi: bins.hi[i],
	};
}

/* the points arrive at the playing position; the last one is the newest */
function lane_add_points(s: t_lane_state, points: t_lane[]): void
{
	/* 1. only while a track plays and its position is known */
	const pos = s.deps.player.track_pos_s();

	if (!Number.isFinite(pos) || !s.bins.m.length)
		return;
	if (!s.deps.player.is_playing())
		return;
	/* 2. each point is 0.1 s after the one before it */
	points.forEach((point, i) =>
	{
		const at_s = pos - (points.length - 1 - i) * 0.1;

		lane_write_point(s, point, at_s);
	});
}

function lane_write_point(s: t_lane_state, point: t_lane, at_s: number): void
{
	/* 1. outside the track, or too quiet to be heard: skipped */
	const b = Math.floor(at_s / LANE_RES);

	if (b < 0 || b >= s.bins.m.length)
		return;
	if (!(point.m > HEARD_DB))
		return;
	/* 2. the four values of the bin */
	s.bins.m[b] = point.m;
	s.bins.lo[b] = point.lo;
	s.bins.mid[b] = point.mid;
	s.bins.hi[b] = point.hi;
}

/* a new track: bins for all of it, and no ghost until the last play arrives */
function lane_start_track(s: t_lane_state, length_s: number): void
{
	const secs = length_s || UNKNOWN_LENGTH_S;
	const count = Math.max(1, Math.ceil(secs / LANE_RES));

	s.bins = lane_empty_bins(count);
	s.ghost = null;
}

/* the ghost is the last play's lane, resampled to this track's bins */
function lane_set_ghost(s: t_lane_state, lane: t_lane_json | null): void
{
	/* 1. nothing, or a lane without its four arrays, means no ghost */
	if (!lane || !lane_has_arrays(lane))
	{
		s.ghost = null;
		return;
	}
	/* 2. resample each array to the bins of this track */
	const count = s.bins.m.length;

	s.ghost = {
		m: lane_resample(lane.m, lane.res, count),
		lo: lane_resample(lane.lo, lane.res, count),
		mid: lane_resample(lane.mid, lane.res, count),
		hi: lane_resample(lane.hi, lane.res, count),
	};
}

function lane_has_arrays(lane: t_lane_json): boolean
{
	return Array.isArray(lane.m) && Array.isArray(lane.lo)
		&& Array.isArray(lane.mid) && Array.isArray(lane.hi);
}

function lane_resample(
	values: (number | null)[], res: number, count: number): Float32Array
{
	const out = new Float32Array(count).fill(NaN);
	const k = (res ?? LANE_RES) / LANE_RES;

	values.forEach((v, i) =>
	{
		const j = Math.floor(i * k);

		if (j < count && v != null)
			out[j] = v;
	});
	return out;
}

/* the lane as it is stored: 0.1 dB, null where not heard */
function lane_to_json(s: t_lane_state): t_lane_json
{
	return {
		res: LANE_RES,
		m: lane_round(s.bins.m),
		lo: lane_round(s.bins.lo),
		mid: lane_round(s.bins.mid),
		hi: lane_round(s.bins.hi),
	};
}

function lane_round(a: Float32Array): (number | null)[]
{
	return Array.from(a, (v) =>
		Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
}

/* the track's own bin, else the ghost's; ghost = true for the second */
function lane_source(s: t_lane_state, bin: number): t_source | null
{
	const own = lane_bin_at(s.bins, bin);

	if (Number.isFinite(own.m))
		return { ...own, ghost: false };
	if (!s.ghost || !Number.isFinite(s.ghost.m[bin]))
		return null;
	return { ...lane_bin_at(s.ghost, bin), ghost: true };
}

/* alpha: the ghost faint, the played part brighter than the rest */
function lane_column(s: t_lane_state, bin: number, pos: number): t_column | null
{
	const src = lane_source(s, bin);

	if (src === null)
		return null;
	if (src.ghost)
		return { ...src, alpha: 0.22 };
	if (bin * LANE_RES < pos)
		return { ...src, alpha: 0.8 };
	return { ...src, alpha: 0.45 };
}

function lane_draw(s: t_lane_state): void
{
	/* 1. clear, and stop when there is no length or no bins yet */
	const { canvas, ctx, player } = s.deps;
	const w = canvas.width;
	const h = canvas.height;

	ctx.clearRect(0, 0, w, h);
	const len = player.now().length ?? 0;
	const count = s.bins.m.length;

	if (!len || !count || w < 2)
		return;
	/* 2. one column per device pixel, each from the bin under it */
	const pos = player.track_pos_s();
	const img = ctx.createImageData(w, h);
	const frame: t_frame = { data: img.data, w, h };

	for (let x = 0; x < w; x++)
	{
		const bin = Math.min(count - 1, Math.floor((x / w) * count));
		const col = lane_column(s, bin, pos);

		if (col !== null)
			lane_paint(s, frame, x, col);
	}
	ctx.putImageData(img, 0, 0);
	/* 3. the playhead: a 2 px accent line at the position */
	if (Number.isFinite(pos))
		lane_playhead(s, len, pos);
}

/* height by loudness; colour is the low/mid/high mix */
function lane_paint(
	s: t_lane_state, frame: t_frame, x: number, col: t_column): void
{
	/* 1. how tall: 5 % of the lane up to all of it, from -40 to -5 LUFS */
	const mid = frame.h / 2;
	const half = Math.max(
		1, (lib_clamp((col.m + 40) / 35, 0.05, 1) * (frame.h - 2)) / 2);
	/* 2. the colour, then the pixels from the top to the bottom of it */
	const rgb = lane_colour(s, col);

	for (let y = Math.floor(mid - half); y <= Math.ceil(mid + half); y++)
	{
		if (y < 0 || y >= frame.h)
			continue;
		const o = (y * frame.w + x) * 4;

		frame.data[o] = rgb[0];
		frame.data[o + 1] = rgb[1];
		frame.data[o + 2] = rgb[2];
		frame.data[o + 3] = 255 * col.alpha;
	}
}

/* highs carry less power, so mids get +4 dB and highs +12 dB to be weighed */
function lane_colour(s: t_lane_state, col: t_column): number[]
{
	/* 1. the three weights, relative to the loudest band */
	const top = Math.max(col.lo, col.mid + 4, col.hi + 12);
	const wl = 10 ** ((col.lo - top) / 12);
	const wm = 10 ** ((col.mid + 4 - top) / 12);
	const wh = 10 ** ((col.hi + 12 - top) / 12);
	const ws = wl + wm + wh || 1;
	/* 2. the weighted mix of the low, mid and high role colours */
	const theme = s.deps.theme;
	const lo = theme.rgb("lo");
	const mid = theme.rgb("mid");
	const hi = theme.rgb("hi");

	return [0, 1, 2].map((k) =>
		(lo[k] * wl + mid[k] * wm + hi[k] * wh) / ws);
}

function lane_playhead(s: t_lane_state, len: number, pos: number): void
{
	const { canvas, ctx, surface, theme } = s.deps;
	const dpr = surface.dpr();

	ctx.fillStyle = theme.roles().accent;
	const x = Math.round((pos / len) * canvas.width) - dpr;

	ctx.fillRect(x, 0, 2 * dpr, canvas.height);
}

/* hover text for a point on the lane, in device pixels */
function lane_readout(s: t_lane_state, x: number): string
{
	/* 1. outside the canvas, or no track: a hint or nothing */
	const { canvas, player } = s.deps;
	const len = player.now().length ?? 0;
	const count = s.bins.m.length;

	if (x < 0 || x >= canvas.width)
		return "";
	if (!len || !count)
		return "track lane · fills in as the song plays (needs Spotify)";
	/* 2. the bin under the pointer: its own value, else the ghost's */
	const p = (x / canvas.width) * len;
	const b = Math.min(count - 1, Math.floor(p / LANE_RES));
	const src = lane_source(s, b);

	if (src === null)
		return `${format_mmss(p)} · not heard yet`;
	const tag = src.ghost ? " (last play)" : "";

	return `${format_mmss(p)} · M ${format_num(src.m)} LUFS · `
		+ `low/mid/high ${format_num(src.lo, 0)}/${format_num(src.mid, 0)}/`
		+ `${format_num(src.hi, 0)} dB${tag}`;
}
