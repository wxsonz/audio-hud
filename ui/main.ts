// ui/main.ts: the one wiring file of the browser page (SHAPE-4): create every
// ui owner, hand each its deps, start. It holds no rules; the world (document,
// fetch, worker, clock) comes in as one `t_main_env`, so a test can fake it.
import { PLACE_MAIN, PLACE_PATTERN, TONE_SMOOTH } from "../shared/index.ts";
import type
{
	t_cols, t_from_worker, t_lane, t_now, t_stats, t_tile, t_to_worker,
} from "../shared/index.ts";
import type
{
	t_feed_view, t_player_view, t_tile_deps,
} from "../shared/ui_context.ts";
import type { t_storage } from "../lib/index.ts";
import { lib_is_finite, lib_store_create } from "../lib/index.ts";
import { arrange_create } from "./arrange/index.ts";
import { controls_create } from "./controls/index.ts";
import { faces_create } from "./faces/index.ts";
import { look_create } from "./look/index.ts";
import { feed_create } from "./feed/index.ts";
import type { t_glide_flags } from "./feed/index.ts";
import { hover_create } from "./hover/index.ts";
import { lane_create, lane_empty, lane_text } from "./lane/index.ts";
import type { t_lane_ui } from "./lane/index.ts";
import { layout_create } from "./layout/index.ts";
import type { t_layout_ui } from "./layout/index.ts";
import { nowplaying_create } from "./nowplaying/index.ts";
import type { t_events_source, t_nowplaying } from "./nowplaying/index.ts";
import {
	page_dom, page_set_html, page_set_on, page_set_status, page_set_text,
} from "./page/index.ts";
import { page_set_tile } from "./page/index.ts";
import type { t_dom } from "./page/index.ts";
import { playlog_create } from "./playlog/index.ts";
import type { t_playlog } from "./playlog/index.ts";
import { radar_create } from "./radar/index.ts";
import { schedule_create } from "./schedule/index.ts";
import type { t_schedule } from "./schedule/index.ts";
import { spectrogram_create } from "./spectrogram/index.ts";
import type { t_spectrogram } from "./spectrogram/index.ts";
import { surface_create } from "./surface/index.ts";
import { APP_DEFAULT, theme_create } from "./theme/index.ts";
import { tile_chain_create } from "./tile_chain/index.ts";
import { tile_harmony_create } from "./tile_harmony/index.ts";
import { tile_loudness_create } from "./tile_loudness/index.ts";
import { tile_rhythm_create } from "./tile_rhythm/index.ts";
import { tile_stereo_create } from "./tile_stereo/index.ts";
import { tile_tone_create } from "./tile_tone/index.ts";
import { tile_track_create } from "./tile_track/index.ts";
import { update_create } from "./update/index.ts";
import { view_create } from "./view/index.ts";
import { winbar_start } from "./winbar/index.ts";

/* the part of a fetch reply the page reads */
export type t_reply =
{
	ok: boolean;
	json: () => Promise<unknown>;
	text: () => Promise<string>;
};

/* the audio worker as the page sees it: messages in and out */
export type t_worker =
{
	post: (msg: t_to_worker) => void;
	listen: (fn: (msg: t_from_worker) => void) => void;
};

/* everything the page takes from the browser */
export type t_main_env =
{
	doc: Document;
	win: Window;
	storage: t_storage | null;
	/* location.search: ?tap=, ?embed, ?place= and ?only= */
	search: string;
	/* location.href and navigator.userAgent: for copy diagnostics */
	href: () => string;
	user_agent: () => string;
	fetch: (url: string, init?: RequestInit) => Promise<t_reply>;
	new_worker: () => t_worker;
	open_events: () => t_events_source;
	request_frame: (fn: (ts_ms: number) => void) => number;
	cancel_frame: (handle: number) => void;
	/* one-shot timer for the schedule: fn runs once after ms (setTimeout) */
	set_timer: (fn: () => void, ms: number) => number;
	clear_timer: (id: number) => void;
	/* performance.now(): frame and beat time */
	perf_ms: () => number;
	/* Date.now(): the player's `at` and the time a track was played */
	wall_ms: () => number;
	device_pixel_ratio: () => number;
	prefers_dark: () => boolean;
	viewport: () => { w: number; h: number };
	visible: () => boolean;
	copy_text: (text: string) => Promise<void>;
	later: (ms: number, fn: () => void) => void;
	/* call fn (coalesced by the caller) when any of the elements resizes */
	observe: (els: HTMLElement[], fn: () => void) => void;
	/* open this page again with another query (location.search = ...), and
		reload it as it is */
	go: (search: string) => void;
	reload: () => void;
};

export type t_main = { ready: Promise<void> };

/* any input marks every canvas; the pointer and focus also say "seen" */
const INPUT_EVENTS = [
	"keydown", "pointerdown", "pointermove", "wheel", "contextmenu",
];
const SEEN_EVENTS = ["pointermove", "focus"];
const LISTEN = { capture: true, passive: true };

/* the page's own bits of state: the flags and the frame counter */
type t_main_state =
{
	ready: boolean;
	on_screen: boolean;
	resize_queued: boolean;
	frames: number;
	frames_at: number;
};

/* ids of the canvases whose display copies are still gliding */
function main_glide_ids(flags: t_glide_flags): string[]
{
	const ids: string[] = [];

	if (flags.tone)
		ids.push("tone");
	if (flags.bal)
		ids.push("bal");
	if (flags.stereo)
		ids.push("stereo", "radar");
	return ids;
}

/* ids that move between data updates while the music plays */
function main_clock_ids(feed: t_feed_view, player: t_player_view): string[]
{
	/* 1. nothing moves while it is not playing */
	if (!player.is_playing())
		return [];
	const ids = ["lane"];
	const tempo = feed.tempo();
	const stats = feed.stats();

	/* 2. the bar playhead, the beat grid, the live chord */
	if (lib_is_finite(feed.bar_wall_ms()) && lib_is_finite(feed.bar_ms()))
		ids.push("neck");
	if (tempo && lib_is_finite(tempo.period)
		&& lib_is_finite(feed.beat_wall_ms()))
		ids.push("rhythm");
	if (stats?.timeline?.length)
		ids.push("func");
	return ids;
}

/* the window's place: ?place= when it is a place name, else main */
function main_place_of(params: URLSearchParams): string
{
	const place = params.get("place") ?? PLACE_MAIN;

	return PLACE_PATTERN.test(place) ? place : PLACE_MAIN;
}

/* a server path for a place: main asks the plain path, as before */
function main_place_url(path: string, place: string): string
{
	if (place === PLACE_MAIN)
		return path;
	return `${path}?place=${encodeURIComponent(place)}`;
}

/* JSON in, JSON out over fetch: the helpers the owners take as deps */
function main_fetch_json(
	env: t_main_env, url: string): Promise<unknown>
{
	return env.fetch(url).then((r) => r.json());
}

function main_send_json(
	env: t_main_env, method: string, url: string, body: unknown): Promise<void>
{
	const init = {
		method,
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	};

	return env.fetch(url, init).then(() => undefined);
}

/* the classes of the app and the modules that follow the view */
function main_view_classes(
	dom: t_dom, layout: t_layout_ui,
	view: { nerd_level: () => number; depth: (id: string) => number;
		focus: () => number }): void
{
	const shown = layout.shown_ids();
	const focus = view.focus();

	/* 1. the nerd and full classes of the app */
	dom.app.classList.toggle("nerd", view.nerd_level() > 0);
	dom.app.classList.toggle("full", view.nerd_level() === 2);
	/* 2. depth and focus classes of each module */
	for (const d of layout.defs())
	{
		d.el.classList.toggle("d1", view.depth(d.id) === 1);
		d.el.classList.toggle("d2", view.depth(d.id) === 2);
		d.el.classList.toggle("focus", focus >= 0 && shown[focus] === d.id);
	}
}

export function main_start(env: t_main_env): t_main
{
	/* 1. the page, the store, the worker, the page's own flags */
	const dom = page_dom(env.doc);
	const params = new URLSearchParams(env.search);
	/* the window's place, and the store the owners use: its look keys are
	 * shared with every window of the place through the server (ui/look,
	 * decisions 014, 015) */
	const place = main_place_of(params);
	const look = look_create({
		store: lib_store_create("audio-hud", env.storage),
		place,
		put: (settings) => void main_send_json(env, "PUT",
			main_place_url("/look", place), settings),
		on_change: () => reload_look(),
	});
	const store = look.store;
	const update = update_create(store);
	const worker = env.new_worker();
	const state: t_main_state =
	{
		ready: false, on_screen: true, resize_queued: false,
		frames: 0, frames_at: env.perf_ms(),
	};
	let schedule!: t_schedule;
	let layout!: t_layout_ui;
	let playlog!: t_playlog;
	let lane!: t_lane_ui;
	let spectrogram!: t_spectrogram;
	/* the page errors, the last five: for copy diagnostics */
	const errors: string[] = [];

	/* 2. the look: theme, surface, the user's view */
	const theme = theme_create({
		store,
		root_style: env.doc.documentElement.style,
		prefers_dark: env.prefers_dark,
		on_change: () =>
		{
			if (!state.ready)
				return;
			schedule.mark_all();
			spectrogram.redraw();
		},
	});
	const surface = surface_create({
		device_pixel_ratio: env.device_pixel_ratio, theme,
	});
	const view = view_create(store);

	/* 3. the owners of data: feed, player, play log */
	const feed = feed_create({
		now_ms: env.perf_ms,
		mark: (ids) => schedule.mark(ids),
		on_cols: (cols: t_cols) =>
		{
			spectrogram.add_columns(cols);
			schedule.mark(["spec"]);
		},
		on_lane: (points: t_lane[]) =>
		{
			lane.add_points(points);
			schedule.mark(["lane", "loud"]);
		},
		on_stats: (s: t_stats) =>
		{
			playlog.on_stats(s, nowplaying.is_playing());
			if (!state.on_screen)
				return;
			refresh_text();
			hover.refresh();
		},
	});
	const nowplaying = nowplaying_create({
		open_events: env.open_events,
		post: worker.post,
		store,
		launcher_tap: params.get("tap") ?? "",
		only: params.get("only") ?? "",
		embedded: params.has("embed"),
		mark_all: () =>
		{
			schedule.mark_all();
			/* the state changes right after this call: write the text then */
			env.later(0, refresh_text);
		},
		now_ms: env.wall_ms,
		on_track_change: (previous: t_now | null, next: t_now) =>
		{
			playlog.on_track_change(previous, next, feed.stats(), {
				tap: nowplaying.tap(), gain_db: nowplaying.gain_db(),
			});
			lane.start_track(next.length ?? 0);
		},
		on_vis: (on) => set_on_screen(on),
		on_chain_change: () => layout.apply(),
		on_theme: fetch_theme,
		on_update: (text) =>
		{
			update.on_event(text);
			refresh_text();
		},
		on_look: look.receive,
		on_boot: (text) =>
		{
			if (update.on_boot(text))
				env.reload();
		},
	});
	playlog = playlog_create({
		fetch_json: (url) => main_fetch_json(env, url),
		post_json: (url, body) => main_send_json(env, "POST", url, body),
		now_ms: env.wall_ms,
		on_ghost: (ghost) => lane.set_ghost(ghost),
		lane_json: () => lane.to_json(),
		on_library: () => schedule.mark_all(),
		tap: () => nowplaying.tap(),
	});

	/* 4. the faces, then the canvases and the tiles that read the views */
	const faces = faces_create({
		view, tiles: dom.tiles, extra_ids: ["track", "chain"],
		request_layout: queue_layout,
	});
	lane = lane_create({
		canvas: dom.lane_canvas, ctx: dom.lane_canvas.getContext("2d")!,
		surface, theme, player: nowplaying,
	});
	spectrogram = spectrogram_create({
		canvas: dom.spec, axis_canvas: dom.spec_axis,
		ctx: dom.spec.getContext("2d", { alpha: false })!,
		surface, theme, view,
	});
	const radar = radar_create({
		canvas: dom.radar, bg_canvas: dom.radar_bg,
		ctx: dom.radar.getContext("2d")!, surface, theme, feed, view,
	});
	const deps_for = (id: string): t_tile_deps => ({
		id, canvas: dom.tiles[id].cv, ctx: dom.tiles[id].ctx,
		surface, theme, feed, player: nowplaying, library: playlog, view,
		carries_values: faces.carries_values,
	});
	const tiles: t_tile[] = [
		...tile_loudness_create(deps_for), ...tile_rhythm_create(deps_for),
		...tile_tone_create(deps_for), ...tile_stereo_create(deps_for),
		...tile_harmony_create(deps_for), ...tile_track_create(deps_for),
		...tile_chain_create(deps_for),
	];
	const drawers = [spectrogram, radar, lane, ...tiles];

	/* 5. layout, hover, schedule, controls */
	layout = layout_create({
		dom, view, player: nowplaying,
		fetch_json: (url) => main_fetch_json(env, main_place_url(url, place)),
		put_json: (url, body) => main_send_json(env, "PUT",
			main_place_url(url, place), body),
		get_sources: () => nowplaying.saved_sources(),
		queue_layout,
		on_change: apply_view,
		set_timer: env.set_timer,
		clear_timer: env.clear_timer,
	});
	const canvases: Record<string, HTMLCanvasElement> = {
		lane: dom.lane_canvas, spec: dom.spec, radar: dom.radar,
	};
	for (const t of tiles)
		canvases[t.id] = dom.tiles[t.id].cv;
	const hover = hover_create({
		tip: dom.tip,
		areas: [dom.main, dom.lane],
		readouts: Object.fromEntries(drawers.map((d) => [d.id, d.readout])),
		canvas_of: (id) => canvases[id] ?? null,
		dpr: surface.dpr,
		viewport: env.viewport,
	});
	schedule = schedule_create({
		drawers,
		shown: () => ["lane", ...layout.shown_ids().filter(on_canvas)],
		clocks: () => main_clock_ids(feed, nowplaying),
		glide: (dt_s) => main_glide_ids(feed.glide_step(dt_s)),
		request_frame: env.request_frame,
		cancel_frame: env.cancel_frame,
		set_timer: env.set_timer,
		clear_timer: env.clear_timer,
		now_ms: env.perf_ms,
		visible: env.visible,
		on_frame: count_frame,
	});
	/* the smoothing of tone and balance in force: the engine told, and the
	 * page's glide on only while the engine averages (off is raw) */
	const apply_tone_smooth = (): void =>
	{
		const row = TONE_SMOOTH.find(([n]) => n === view.tone_smooth())!;

		feed.set_tone_glide(row[1] > 0);
		worker.post({ t: "smooth", name: row[0] });
	};
	/* the menu's choice: saved (and shared), then in force */
	const set_tone_smooth = (name: string): void =>
	{
		view.set_tone_smooth(name);
		apply_tone_smooth();
	};
	/* the spectrogram's bands aligned in time: the engine told; the menu's
	 * choice is saved (and shared), then in force */
	const apply_spec_align = (): void =>
		worker.post({ t: "align", on: view.spec_align() });
	const set_spec_align = (on: boolean): void =>
	{
		view.set_spec_align(on);
		apply_spec_align();
	};
	const controls = controls_create({
		dom, view, layout, nowplaying, hover, feed, library: playlog,
		player: nowplaying,
		set_offset_ms: feed.set_offset_ms,
		redraw_spectrogram: () => spectrogram.redraw(),
		next_palette: theme.next_palette,
		palette_name: theme.palette_name,
		even_contrast: theme.even_contrast,
		set_even_contrast: theme.set_even_contrast,
		reset_means: playlog.reset_means,
		update_on: update.enabled,
		set_update_check: (on) =>
		{
			update.set_enabled(on);
			void main_send_json(env, "POST", "/update", { check: on });
			refresh_text();
		},
		set_tone_smooth,
		set_spec_align,
		place: () => place,
		places: look.places,
		go_place,
		new_place: () => void new_place(),
		post_worker: worker.post,
		apply_view,
		copy_text: env.copy_text,
		clear_ee: feed.clear_ee,
		viewport: env.viewport,
		later: env.later,
		page: () => ({
			href: env.href(), user_agent: env.user_agent(),
			errors: errors.slice(),
		}),
	});

	const arrange = arrange_create({
		main: dom.main, layout, hover, viewport: env.viewport, later: env.later,
	});

	/* a tile with numbers only (arrangement "num") has no canvas to draw */
	function on_canvas(id: string): boolean
	{
		return !(id in dom.tiles) || faces.arr_mode(id) !== "num";
	}

	/* the lane's words, then every tile's header, numbers and face */
	function refresh_text(): void
	{
		const s = feed.stats();
		const empty = lane_empty({
			playing: nowplaying.is_playing(), level: s ? s.level : null,
			stream: feed.stream_status(), sources: nowplaying.sources(),
			tap: nowplaying.tap(),
		});

		page_set_on(dom.empty, empty.on);
		page_set_text(dom.empty_sub, empty.sub);
		const text = lane_text({
			stats: s, tempo: feed.tempo(), stream: feed.stream_status(),
			player: nowplaying, view, update_html: update.note(),
		});

		page_set_text(dom.lane_title, text.title);
		page_set_text(dom.lane_artist, text.artist);
		page_set_status(dom.lane_status, text.status.text, text.status.level);
		page_set_html(dom.lane_right, text.right_html);
		if (!s)
			return;
		page_set_html(dom.lane_nums, text.nums_html);
		for (const t of tiles)
		{
			page_set_tile(dom.tiles[t.id], t.view(s));
			faces.layout(t.id, t.cells(s));
		}
	}

	/* the view changed (a key, a menu, a layout edit): show it everywhere */
	function apply_view(): void
	{
		main_view_classes(dom, layout, view);
		layout.apply();
		refresh_text();
		schedule.mark_all();
	}

	/* size every canvas to its box, then repaint */
	function resize_all(): void
	{
		const force = surface.update();
		const spec_changed = surface.fit(dom.spec) || force;
		const axis_changed = surface.fit(dom.spec_axis) || force;

		layout.fit();
		surface.fit(dom.lane_canvas);
		for (const t of tiles)
			surface.fit(dom.tiles[t.id].cv);
		if (spec_changed)
			spectrogram.resize();
		if (axis_changed)
			spectrogram.draw_axis();
		radar.resize();
		schedule.mark_all();
	}

	/* many resize events in one frame make one resize_all */
	function queue_layout(): void
	{
		if (state.resize_queued)
			return;
		state.resize_queued = true;
		env.request_frame(() =>
		{
			state.resize_queued = false;
			resize_all();
		});
	}

	/* off screen (KWin): nothing draws; back on screen: catch up once */
	function set_on_screen(on: boolean): void
	{
		const was = state.on_screen;

		state.on_screen = on;
		schedule.set_on_screen(on);
		if (on && !was)
			refresh_text();
	}

	/* the pointer or the focus here means it is seen, whatever KWin said */
	function note_seen(): void
	{
		if (state.on_screen)
			return;
		state.on_screen = true;
		schedule.note_visible();
		refresh_text();
	}

	/* the frames per second the nerd view shows */
	function count_frame(drew: boolean, ts_ms: number): void
	{
		if (!drew)
			return;
		state.frames++;
		if (ts_ms - state.frames_at < 1000)
			return;
		view.set_fps(state.frames);
		state.frames = 0;
		state.frames_at = ts_ms;
	}

	/* the theme file changed (SSE `theme`): resolve its text, no timer */
	/* open this window in another place (the URL keeps its other flags) */
	function go_place(name: string): void
	{
		const next = new URLSearchParams(params);

		if (name === PLACE_MAIN)
			next.delete("place");
		else
			next.set("place", name);
		env.go(`?${next}`);
	}

	/* a new place, place-2, place-3, ...: a copy of this one's layout file
	 * and look, then this window goes there */
	async function new_place(): Promise<void>
	{
		/* 1. the first free name */
		const taken = look.places();
		let n = 2;

		while (taken.includes(`place-${n}`))
			n++;
		const name = `place-${n}`;
		/* 2. the copy; a layout that could not be read is left to defaults */
		const here = main_place_url("/layout", place);
		const there = main_place_url("/layout", name);
		const file = await main_fetch_json(env, here).catch(() => null);

		if (typeof file === "object" && file !== null && "layouts" in file)
			await main_send_json(env, "PUT", there, file);
		await main_send_json(env, "PUT", main_place_url("/look", name),
			look.snapshot());
		/* 3. there */
		go_place(name);
	}

	/* another window changed the look: the owners read it again, then the
	 * spectrogram and every canvas repaint */
	function reload_look(): void
	{
		theme.reload_look();
		view.reload_look();
		apply_tone_smooth();
		apply_spec_align();
		spectrogram.redraw();
		schedule.mark_all();
		refresh_text();
	}

	function fetch_theme(): void
	{
		env.fetch("/theme").then((r) => r.text())
			.then((text) => theme.resolve(text))
			.catch(() => undefined);
	}

	/* 6. start: the look, the input, the sizes */
	state.ready = true;
	worker.listen((msg) => feed.on_message(msg));
	if (params.has("embed"))
		dom.app.classList.add("embed");
	theme.apply(APP_DEFAULT);
	feed.set_offset_ms(view.offset_ms());
	/* the server checks for updates only while the page says so */
	if (!update.enabled())
		void main_send_json(env, "POST", "/update", { check: false });
	arrange.install(env.win);
	controls.install(env.win);
	for (const name of INPUT_EVENTS)
		env.win.addEventListener(name, () => schedule.mark_all(), LISTEN);
	for (const name of SEEN_EVENTS)
		env.win.addEventListener(name, note_seen, LISTEN);
	env.doc.addEventListener("visibilitychange", () => schedule.note_visible());
	env.win.addEventListener("error", (e: Event) =>
		main_note_error(errors, main_event_text(e, "message")));
	env.win.addEventListener("unhandledrejection", (e: Event) =>
		main_note_error(errors, main_event_text(e, "reason")));
	env.observe([
		dom.main, dom.lane_wave, ...layout.defs().map((d) => d.el),
		...tiles.map((t) => dom.tiles[t.id].cv),
	], queue_layout);
	apply_view();
	resize_all();
	if (view.nerd_level() > 0)
		worker.post({ t: "heard", on: true });
	apply_tone_smooth();
	apply_spec_align();

	/* 7. the data: window bar, theme, the layout file, the capture, events */
	void winbar_start({
		fetch: env.fetch, app: dom.app, lane: dom.lane,
		controls: dom.win_controls,
	});
	fetch_theme();
	return { ready: main_load(layout, nowplaying, apply_view)
		.then(() => playlog.refresh_library()) };
}

/* the layout file, then the capture it names, then the live events */
async function main_load(
	layout: t_layout_ui, nowplaying: t_nowplaying,
	apply_view: () => void): Promise<void>
{
	const file = await layout.load();

	apply_view();
	if (file?.sources)
		nowplaying.set_sources(file.sources);
	else
		nowplaying.restart_source();
	nowplaying.connect();
}

/* keep the last five page errors, one short line each */
function main_note_error(errors: string[], text: string): void
{
	errors.push(text.replace(/\s+/g, " ").slice(0, 300));
	if (errors.length > 5)
		errors.shift();
}

/* a field of an error event (its message, or a rejection's reason) as text */
function main_event_text(e: Event, field: string): string
{
	const v = (e as unknown as Record<string, unknown>)[field];

	return v === undefined ? e.type : String(v);
}

/* localStorage can throw on access (blocked site data): then no store */
function main_local_storage(): t_storage | null
{
	try
	{
		return localStorage;
	}
	catch
	{
		return null;
	}
}

/* the real browser, as one env */
export function main_browser_env(): t_main_env
{
	/* 1. each door of the page into the browser */
	return {
		doc: document,
		win: window,
		storage: main_local_storage(),
		search: location.search,
		href: () => location.href,
		user_agent: () => navigator.userAgent,
		fetch: (url, init) => fetch(url, init),
		new_worker: () =>
		{
			const w = new Worker(
				"/ui/audio_clock/worker_entry.ts", { type: "module" });

			return {
				post: (msg) => w.postMessage(msg),
				listen: (fn) =>
				{
					w.onmessage = (ev: MessageEvent) => fn(ev.data);
				},
			};
		},
		open_events: () =>
		{
			const es = new EventSource("/events");

			return {
				addEventListener: (name, fn) =>
					es.addEventListener(name, (e) => fn(e as MessageEvent)),
			};
		},
		request_frame: (fn) => requestAnimationFrame(fn),
		cancel_frame: (handle) => cancelAnimationFrame(handle),
		set_timer: (fn, ms) => setTimeout(fn, ms) as unknown as number,
		clear_timer: (id) => clearTimeout(id),
		perf_ms: () => performance.now(),
		wall_ms: () => Date.now(),
		device_pixel_ratio: () => devicePixelRatio,
		prefers_dark: () => matchMedia("(prefers-color-scheme: dark)").matches,
		viewport: () => ({ w: innerWidth, h: innerHeight }),
		go: (search) =>
		{
			location.search = search;
		},
		reload: () => location.reload(),
		visible: () => document.visibilityState === "visible",
		copy_text: (text) => navigator.clipboard.writeText(text),
		later: (ms, fn) =>
		{
			setTimeout(fn, ms);
		},
		observe: (els, fn) =>
		{
			const ro = new ResizeObserver(fn);

			for (const el of els)
				ro.observe(el);
		},
	};
}

/* in a browser the page starts itself; under node (tests) nothing runs */
if (typeof document !== "undefined")
	main_start(main_browser_env());
