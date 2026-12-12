// Fakes for the views a ui folder reads (shared/ui_context.ts) and a canvas
// that records what is drawn, so a tile can be tested without a browser
// (PROOF-9). Each fake returns plain defaults; a test overrides what it needs.
import type
{
	t_feed_view, t_library_view, t_player_view, t_surface_view, t_theme_view,
	t_tile_deps, t_view_view,
} from "../../shared/ui_context.ts";
import { RADAR_BANDS, ROWS } from "../../shared/index.ts";

export type t_call = string;

/* a 2d context that logs every call and property write as text */
export function fake_ctx(log: t_call[]): CanvasRenderingContext2D
{
	/* 1. the values written so far, and the proxy that logs the rest */
	const props: Record<string, unknown> = {};
	const target = {};
	const proxy = new Proxy(target, {
		get(_t, name: string)
		{
			if (name === "measureText")
				return (txt: string) => ({ width: txt.length * 6 });
			if (name in props)
				return props[name];
			return (...args: unknown[]) =>
			{
				log.push(`${name}(${args.map((a) => String(a)).join(", ")})`);
				return { addColorStop: () => undefined };
			};
		},
		set(_t, name: string, value: unknown)
		{
			props[name] = value;
			log.push(`${name} = ${String(value)}`);
			return true;
		},
	});

	return proxy as unknown as CanvasRenderingContext2D;
}

export function fake_canvas(
	w = 200, h = 100, log: t_call[] = []): HTMLCanvasElement
{
	const ctx = fake_ctx(log);

	return {
		width: w, height: h, clientWidth: w, clientHeight: h,
		getContext: () => ctx,
	} as unknown as HTMLCanvasElement;
}

export function fake_surface(dpr = 1): t_surface_view
{
	return {
		dpr: () => dpr,
		font: (px) => `${px * dpr}px monospace`,
		fit: () => false,
		tag: () => undefined,
		freq_ticks: () => undefined,
		freq_x: (f, w) => (Math.log(f / 20) / Math.log(1000)) * w,
		log_row: (f, h) => (1 - Math.log(f / 20) / Math.log(1000)) * (h - 1),
	};
}

export function fake_theme(): t_theme_view
{
	/* 1. roles and scratch arrays, then the view over them */
	const roles: Record<string, string> = {
		bg: "#000000", fg: "#ffffff", muted: "#888888", subtle: "#aaaaaa",
		surface0: "#111111", surface1: "#222222", surface2: "#333333",
		accent: "#ffb23c", red: "#ff0000", orange: "#ff8800", yellow: "#ffff00",
		green: "#00ff00", blue: "#0000ff", cyan: "#00ffff", magenta: "#ff00ff",
	};
	const lut = new Uint8ClampedArray(256 * 3);
	const tmp = new Float64Array(3);

	return {
		roles: () => roles,
		ok: () => roles.green,
		warn: () => roles.yellow,
		bad: () => roles.red,
		rgba: (hex, alpha) => `rgba(${hex},${alpha})`,
		rgb: () => [0, 0, 0],
		dir_rgb: () => tmp,
		freq_rgb: () => tmp,
		band_colors: () => new Array<string>(RADAR_BANDS).fill("rgb(0,0,0)"),
		lut: () => lut,
		palette_name: () => "theme",
	};
}

export function fake_feed(): t_feed_view
{
	/* 1. an empty radar, then a view with nothing heard yet */
	const radar = {
		x: new Float32Array(RADAR_BANDS), y: new Float32Array(RADAR_BANDS),
		lev: new Float32Array(RADAR_BANDS).fill(-120),
	};

	return {
		stats: () => null,
		dsp_load: () => ({ load: 0, dspMs: 0, heard: null }),
		tempo: () => null,
		beat_wall_ms: () => NaN,
		bar_wall_ms: () => NaN,
		bar_ms: () => NaN,
		radar: () => radar,
		radar_display: () => radar,
		long_term_db: () => new Float32Array(ROWS).fill(-300),
		long_term_display: () => new Float32Array(ROWS).fill(-300),
		balance_display: () => new Float64Array(8),
		tone_display: () => ({
			slope: NaN, centroid: NaN, rolloff: NaN, cutoff: NaN, side: NaN,
		}),
		odf: () => ({ values: new Float32Array(1024), count: 0 }),
		loudness_history: () => ({
			m: new Float64Array(200).fill(-Infinity),
			s: new Float64Array(200).fill(-Infinity),
			p: new Float64Array(200).fill(-Infinity),
			count: 0,
		}),
		ee_curve: () => null,
		stream_status: () => ({
			track: "live", heard: "off", tap: "track", sink: "", desc: "",
		}),
	};
}

export function fake_player(): t_player_view
{
	return {
		now: () => ({}),
		chain: () => null,
		track_pos_s: () => NaN,
		is_playing: () => false,
		ee_active: () => false,
		gain_db: () => 0,
		tap: () => "track",
		sources: () => ({ mode: "all", apps: [] }),
		mixed_others: () => [],
		apps: () => [],
	};
}

export function fake_library(): t_library_view
{
	return {
		library: () => ({ n: 0, fields: {} }),
		track_info: () => ({ plays: 0, last: null }),
		mean: () => NaN,
		percentile: () => NaN,
		balance_medians: () => null,
	};
}

export function fake_view(): t_view_view
{
	return {
		nerd_level: () => 0,
		depth: () => 0,
		paused: () => false,
		tilt: () => true,
		spec_gain_db: () => 0,
		offset_ms: () => 0,
		fps: () => 0,
		radar_map: () => false,
	};
}

/* everything a tile folder needs, on fakes; override pieces with `over` */
export type t_fake_deps = t_tile_deps & { log: t_call[] };

export function fake_tile_deps(
	id: string, over: Partial<t_tile_deps> = {}): t_fake_deps
{
	/* 1. one canvas that logs, shared by the deps */
	const log: t_call[] = [];
	const canvas = fake_canvas(200, 100, log);

	return {
		id,
		canvas,
		ctx: canvas.getContext("2d") as CanvasRenderingContext2D,
		surface: fake_surface(),
		theme: fake_theme(),
		feed: fake_feed(),
		player: fake_player(),
		library: fake_library(),
		view: fake_view(),
		carries_values: () => false,
		...over,
		log,
	};
}
