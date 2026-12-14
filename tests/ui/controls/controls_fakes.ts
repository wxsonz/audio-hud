// Fakes for ui/controls tests: elements that keep their listeners, a layout
// that logs its edits, and the whole deps with one shared call log.
import { view_create } from "../../../ui/view/index.ts";
import type { t_view } from "../../../ui/view/index.ts";
import type { t_controls_deps } from "../../../ui/controls/index.ts";
import type { t_mod_def, t_stack } from "../../../ui/layout/index.ts";
import type { t_slot } from "../../../shared/index.ts";

type t_fn = (e: unknown) => void;

export type t_fake_el =
{
	el: HTMLElement;
	classes: Set<string>;
	listeners: Map<string, t_fn[]>;
	html: () => string;
	fire: (type: string, e?: unknown) => void;
	/* the bounding box and the size the element reports */
	box: { left: number; top: number; width: number; height: number };
};

/* an element with a class list, innerHTML, size and listeners */
export function fake_el(): t_fake_el
{
	/* 1. what the element keeps: classes, listeners, size, html */
	const classes = new Set<string>();
	const listeners = new Map<string, t_fn[]>();
	const box = { left: 0, top: 0, width: 100, height: 40 };
	const state = { html: "" };
	const el = {
		classList: {
			add: (...n: string[]) => n.forEach((c) => classes.add(c)),
			remove: (...n: string[]) => n.forEach((c) => classes.delete(c)),
			contains: (c: string) => classes.has(c),
			toggle: (c: string, on?: boolean) =>
			{
				const want = on ?? !classes.has(c);

				if (want)
					classes.add(c);
				else
					classes.delete(c);
				return want;
			},
		},
		get innerHTML() { return state.html; },
		set innerHTML(v: string) { state.html = v; },
		style: { left: "", top: "" },
		offsetWidth: 200,
		offsetHeight: 100,
		draggable: false,
		parentElement: null as unknown,
		addEventListener: (type: string, fn: t_fn) =>
		{
			listeners.set(type, [...(listeners.get(type) ?? []), fn]);
		},
		contains: (n: unknown) => n === el,
		getBoundingClientRect: () => ({
			left: box.left, top: box.top, width: box.width,
			height: box.height, right: box.left + box.width,
			bottom: box.top + box.height,
		}),
	};

	/* 2. the element and the handles a test uses */
	return {
		el: el as unknown as HTMLElement,
		classes,
		listeners,
		html: () => state.html,
		fire: (type, e = {}) =>
		{
			for (const fn of listeners.get(type) ?? [])
				fn(e);
		},
		box,
	};
}

/* the window: only its listeners */
export function fake_win()
{
	const w = fake_el();

	return { win: w.el as unknown as Window, fire: w.fire };
}

/* an event whose target finds `found` for any selector */
export function event_on(found: unknown, extra: object = {}): MouseEvent
{
	return {
		target: { closest: () => found },
		preventDefault: () => undefined,
		stopPropagation: () => undefined,
		...extra,
	} as unknown as MouseEvent;
}

const MOD_IDS = [
	"spec", "radar", "loud", "rhythm", "neck", "tone", "bal", "stereo",
	"harm", "func", "scale", "track", "chain",
];

export type t_fake_layout =
{
	layout: t_controls_deps["layout"];
	slots: t_slot[];
	shown: string[];
	els: Record<string, t_fake_el>;
	cur: { v: number };
	/* the direction setting of the current layout (cycle_stack steps it)
		and whether it stacks top to bottom now */
	stack: { v: t_stack };
	vertical: { v: boolean };
	/* the lines of the current layout; cycle_lines steps them */
	lines: { v: number };
};

export function fake_layout(log: string[]): t_fake_layout
{
	/* 1. the module table: each module has its element; the radar is square */
	const els: Record<string, t_fake_el> = {};
	const defs: t_mod_def[] = MOD_IDS.map((id) =>
	{
		els[id] = fake_el();
		return {
			id, title: `T-${id}`, desc: `D-${id}`, el: els[id].el,
			square: id === "radar",
		};
	});
	const slots: t_slot[] = ["spec", "radar", "loud", "rhythm", "tone"]
		.map((id) => ({ id, w: 1 }));
	const shown = slots.map((s) => s.id);
	const cur = { v: 0 };
	const stack: { v: t_stack } = { v: "auto" };
	const vertical = { v: false };
	const lines = { v: 1 };

	/* 2. every edit is logged; the shown list is moved by the test */
	const layout: t_controls_deps["layout"] = {
		shown_ids: () => shown,
		slots: () => slots,
		cur: () => cur.v,
		names: () => ["mix", "theory", "groove", "everything"],
		defs: () => defs,
		def: (id) => defs.find((d) => d.id === id),
		vertical: () => vertical.v,
		stack: () => stack.v,
		lines: () => lines.v,
		apply: () => log.push("layout.apply"),
		fit: () => log.push("layout.fit"),
		load: () => Promise.resolve(null),
		save: () => log.push("layout.save"),
		switch_to: (i) => log.push(`layout.switch_to ${i}`),
		move_focused: (focus, dir) =>
		{
			log.push(`layout.move_focused ${focus} ${dir}`);
			return focus + dir;
		},
		move_slot: (id, target, after) =>
			log.push(`layout.move_slot ${id} ${target} ${after}`),
		choose: (mode, at, id) => log.push(`layout.choose ${mode} ${at} ${id}`),
		remove_at: (i) =>
		{
			log.push(`layout.remove_at ${i}`);
			slots.splice(i, 1);
			shown.splice(i, 1);
		},
		scale_width: (i, f) =>
			log.push(`layout.scale_width ${i} ${f.toFixed(4)}`),
		toggle_nerd_only: (i) => log.push(`layout.toggle_nerd_only ${i}`),
		cycle_stack: () =>
		{
			log.push("layout.cycle_stack");
			const next: Record<t_stack, t_stack> =
				{ auto: "side", side: "vertical", vertical: "auto" };

			stack.v = next[stack.v];
			vertical.v = stack.v === "vertical";
		},
		cycle_lines: () =>
		{
			log.push("layout.cycle_lines");
			lines.v = (lines.v % 4) + 1;
		},
		reset_current: () => log.push("layout.reset_current"),
		grid_on: () => false,
		cells: () => ({}),
		freeze: () => true,
		snapshot: () => ({ name: "mix", slots: [] }),
		restore: () => log.push("layout.restore"),
		arrange: () => false,
		hold: () => undefined,
		overlay: () => undefined,
		flash_grid: () => undefined,
	};

	return { layout, slots, shown, els, cur, stack, vertical, lines };
}

export type t_fake_world =
{
	deps: t_controls_deps;
	log: string[];
	view: t_view;
	lay: t_fake_layout;
	dom: { help: t_fake_el; picker: t_fake_el; ctx: t_fake_el;
		main: t_fake_el; lane: t_fake_el; menu: t_fake_el };
	timers: { ms: number; fn: () => void }[];
	stored: Map<string, string>;
	copied: { text: string; ok: boolean };
	stats: { v: ReturnType<t_controls_deps["feed"]["stats"]> };
	player: { sources: { mode: "all" | "only" | "except"; apps: string[] };
		tap: string; apps: { app: string; corked: boolean }[];
		graph: boolean; locked: boolean };
};

/* the whole deps on fakes; every request of an owner lands in `log` */
export function fake_world(): t_fake_world
{
	/* 1. the real view over a map; the fakes of the other owners */
	const log: string[] = [];
	/* the first-run tip counts as seen: a test that wants it clears it */
	const stored = new Map<string, string>([["hint", "1"]]);
	const view = view_create({
		get: (k) => stored.get(k) ?? null,
		set: (k, v) => void stored.set(k, v),
	});
	const lay = fake_layout(log);
	const dom = {
		help: fake_el(), picker: fake_el(), ctx: fake_el(),
		main: fake_el(), lane: fake_el(), menu: fake_el(),
	};
	const timers: { ms: number; fn: () => void }[] = [];
	const copied = { text: "", ok: true };
	const stats = { v: null as ReturnType<t_controls_deps["feed"]["stats"]> };
	const player = {
		sources: {
			mode: "all" as "all" | "only" | "except", apps: [] as string[],
		},
		tap: "track",
		apps: [] as { app: string; corked: boolean }[],
		graph: false,
		locked: false,
	};

	/* 2. the deps */
	/* the update check's setting, as the page keeps it */
	const update = { on: true };
	const contrast = { even: true };
	const deps = {
		dom: {
			help: dom.help.el, picker: dom.picker.el, ctx_menu: dom.ctx.el,
			main: dom.main.el, lane: dom.lane.el, menu_btn: dom.menu.el,
		},
		view,
		layout: lay.layout,
		nowplaying: {
			set_tap: (t: string) => log.push(`nowplaying.set_tap ${t}`),
			set_sources: (s: unknown) =>
			{
				log.push(`nowplaying.set_sources ${JSON.stringify(s)}`);
				player.sources = s as typeof player.sources;
			},
			restart_source: () => log.push("nowplaying.restart_source"),
			sources_locked: () => player.locked,
			saved_sources: () => player.sources,
		},
		hover: {
			show: (t: string, x: number, y: number) =>
				log.push(`tip ${t} @${x},${y}`),
			hide: () => log.push("tip off"),
			visible: () => false,
			refresh: () => undefined,
		},
		feed: {
			stats: () => stats.v,
			stream_status: () => ({
				track: "live", heard: "off", tap: "track",
				sink: "easyeffects_sink", desc: "Easy Effects Sink",
			}),
		},
		library: { mean: (k: string) => (k === "PSR" ? 8.34 : NaN) },
		player: {
			now: () => ({ title: "Song", artist: "Band" }),
			chain: () => (player.graph ? { graph: {} } : null),
			gain_db: () => 0,
			tap: () => player.tap,
			sources: () => player.sources,
			apps: () => player.apps,
		},
		set_offset_ms: (ms: number) => log.push(`set_offset_ms ${ms}`),
		redraw_spectrogram: () => log.push("redraw_spectrogram"),
		next_palette: () =>
		{
			log.push("next_palette");
			return "x";
		},
		palette_name: () => "theme",
		reset_means: () => log.push("reset_means"),
		post_worker: (m: unknown) => log.push(`post ${JSON.stringify(m)}`),
		apply_view: () => log.push("apply_view"),
		copy_text: (text: string) =>
		{
			copied.text = text;
			if (copied.ok)
				return Promise.resolve();
			return Promise.reject(new Error("no"));
		},
		clear_ee: () => log.push("clear_ee"),
		even_contrast: () => contrast.even,
		set_even_contrast: (on: boolean) =>
		{
			contrast.even = on;
			log.push(`even_contrast ${on}`);
		},
		update_on: () => update.on,
		set_update_check: (on: boolean) =>
		{
			update.on = on;
			log.push(`update_check ${on}`);
		},
		place: () => "main",
		places: () => ["desk2", "main"],
		go_place: (name: string) => void log.push(`go_place ${name}`),
		new_place: () => void log.push("new_place"),
		set_tone_smooth: (name: string) =>
		{
			view.set_tone_smooth(name);
			log.push(`tone_smooth ${name}`);
		},
		set_spec_align: (on: boolean) =>
		{
			view.set_spec_align(on);
			log.push(`spec_align ${on}`);
		},
		viewport: () => ({ w: 1000, h: 600 }),
		later: (ms: number, fn: () => void) => void timers.push({ ms, fn }),
		page: () => ({
			href: "http://127.0.0.1:8080/", user_agent: "test-agent",
			errors: ["TypeError: boom"],
		}),
	} as unknown as t_controls_deps;

	return { deps, log, view, lay, dom, timers, stored, copied, stats, player };
}
