// A fake browser for ui/main.ts: the page of index.html on fake elements, a
// worker you read and feed by hand, a manual clock and frame queue, and a log
// of what happened in what order (PROOF-9).
import { readFileSync } from "node:fs";
import type { t_from_worker, t_to_worker } from "../../../shared/index.ts";
import { fake_ctx } from "../../support/ui_fakes.ts";
import type { t_fake } from "../page/fake_doc.ts";
import { fake_page } from "../page/fake_doc.ts";
import { main_start } from "../../../ui/main.ts";
import type { t_main, t_main_env, t_reply } from "../../../ui/main.ts";

type t_listener = (e: Record<string, unknown>) => void;

export type t_harness =
{
	env: t_main_env;
	main: t_main;
	/* every message the page sent the worker, in order */
	posts: t_to_worker[];
	/* one line per notable call, in order: "fetch GET /layout", "post start" */
	order: string[];
	/* every fetch as "METHOD url", with its query */
	urls: string[];
	/* the bodies of the fetches: "POST /log" to its parsed json */
	bodies: Record<string, unknown>;
	/* what the canvas contexts were asked, by element id */
	draws: Record<string, string[]>;
	theme_vars: string[];
	/* the worker speaks */
	say: (msg: t_from_worker) => void;
	/* a server event arrives */
	event: (name: string, data: unknown) => void;
	/* the window gets an event: every listener of that name runs */
	fire: (name: string, e?: Record<string, unknown>) => void;
	/* frames requested and not run yet */
	pending_frames: () => number;
	/* run the oldest requested frame at time ts */
	run_frame: (ts: number) => void;
	/* run frames until none is requested (at most `max`); returns the count */
	drain: (max?: number) => number;
	timers: () => number;
	/* runs the short tips and empty-state updates queued by later() */
	flush_later: () => void;
	/* the schedule's one-shot timers that are armed */
	schedule_timers: () => number;
	/* a frame is requested or a timer waits for one: the page will draw */
	wakes: () => number;
	resize: () => void;
	app: t_fake;
	by_id: (id: string) => t_fake | null;
	query: (el: t_fake, sel: string) => t_fake | null;
	wall: { now: number };
};

export type t_options =
{
	/* the /layout reply */
	layout?: unknown;
	/* the /theme reply text */
	theme?: string;
	storage?: Record<string, string>;
	search?: string;
};

/* put the DOM members the folders use on the plain fake elements */
function decorate(el: t_fake, draws: Record<string, string[]>): void
{
	const e = el as unknown as Record<string, unknown>;
	const log: string[] = [];
	const dataset: Record<string, string> = {};
	const box = { left: 0, top: 0, width: 300, height: 200 };

	/* 1. data-* attributes, and the log of this element's canvas */
	for (const [k, v] of Object.entries(el.attrs))
	{
		if (k.startsWith("data-"))
			dataset[k.slice(5)] = v;
	}
	draws[el.id || el.tag] = log;
	/* 2. the members of a DOM element the folders read and write */
	Object.assign(e, {
		style: {}, dataset, clientWidth: 300, clientHeight: 200,
		width: 300, height: 200,
		addEventListener: () => undefined,
		getBoundingClientRect: () => box,
		closest: () => null,
		appendChild: (kid: t_fake) =>
		{
			kid.parent?.kids.splice(kid.parent.kids.indexOf(kid), 1);
			kid.parent = el;
			el.kids.push(kid);
		},
		getContext: () => canvas_ctx(log),
	});
	/* 3. the parent link, the class list, then the children */
	Object.defineProperty(e, "parentElement", { get: () => el.parent });
	Object.assign(el.classList, {
		add: (n: string) => el.classList.toggle(n, true),
		remove: (n: string) => el.classList.toggle(n, false),
	});
	for (const kid of el.kids)
		decorate(kid, draws);
}

/* the recording context, with real pixel buffers where code reads them */
function canvas_ctx(log: string[]): CanvasRenderingContext2D
{
	/* 1. the recorder, with image buffers added */
	const base = fake_ctx(log) as unknown as Record<string, unknown>;

	return new Proxy(base, {
		get(t, name: string)
		{
			if (name === "createImageData")
			{
				return (w: number, h: number) => ({
					data: new Uint8ClampedArray(w * h * 4), width: w, height: h,
				});
			}
			return t[name];
		},
		set(t, name: string, v: unknown)
		{
			t[name] = v;
			return true;
		},
	}) as unknown as CanvasRenderingContext2D;
}

export async function harness_create(
	opts: t_options = {}): Promise<t_harness>
{
	/* 1. the page, and the logs the fakes write */
	const html = readFileSync(
		`${import.meta.dirname}/../../../ui/page/index.html`, "utf8");
	const page = fake_page(html);
	const draws: Record<string, string[]> = {};
	const order: string[] = [];
	const urls: string[] = [];
	const posts: t_to_worker[] = [];
	const bodies: Record<string, unknown> = {};
	const theme_vars: string[] = [];
	const wall = { now: 1_000_000 };
	const app = page.by_id("app") as t_fake;

	decorate(app, draws);
	/* 2. the window, the events, the worker, the frame queue */
	const win_on: Record<string, t_listener[]> = {};
	const event_on: Record<string, t_listener[]> = {};
	const worker_on: ((m: t_from_worker) => void)[] = [];
	const frames: ((ts: number) => void)[] = [];
	const timers: (() => void)[] = [];
	/* the manual clock (performance.now) and the schedule's one-shot timers */
	const clock = { now: 0 };
	const sched = new Map<number, { fn: () => void; at: number }>();
	let sched_id = 0;
	const observers: (() => void)[] = [];
	const root = {
		style: {
			setProperty: (k: string, v: string) => theme_vars.push(`${k}=${v}`),
		},
	};
	const doc = Object.assign(page.doc, {
		documentElement: root,
		addEventListener: () => undefined,
	});
	const reply = (url: string, method: string): unknown =>
	{
		if (url === "/layout" && method === "GET")
			return opts.layout ?? {};
		if (url.startsWith("/library"))
			return { n: 0, fields: {} };
		return { plays: 0, last: null };
	};
	const env: t_main_env = {
		doc,
		win: {
			addEventListener: (name: string, fn: t_listener) =>
			{
				(win_on[name] ??= []).push(fn);
			},
		} as unknown as Window,
		storage: opts.storage
			? {
				getItem: (k) =>
					opts.storage?.[k.replace("audio-hud.", "")] ?? null,
				setItem: (k, v) =>
				{
					opts.storage![k.replace("audio-hud.", "")] = v;
				},
			}
			: null,
		search: opts.search ?? "",
		href: () => "http://127.0.0.1:1/",
		user_agent: () => "test-agent",
		fetch: async (url, init): Promise<t_reply> =>
		{
			const method = init?.method ?? "GET";
			const path = url.split("?")[0];

			order.push(`fetch ${method} ${path}`);
			urls.push(`${method} ${url}`);
			if (init?.body)
				bodies[`${method} ${path}`] = JSON.parse(String(init.body));
			return {
				ok: path !== "/win",
				json: async () => reply(url, method),
				text: async () => opts.theme ?? "{}",
			};
		},
		new_worker: () => ({
			post: (msg) =>
			{
				posts.push(msg);
				order.push(`post ${msg.t}`);
			},
			listen: (fn) =>
			{
				worker_on.push(fn);
			},
		}),
		open_events: () => ({
			addEventListener: (name, fn) =>
			{
				order.push(`listen ${name}`);
				(event_on[name] ??= []).push(fn as t_listener);
			},
		}),
		request_frame: (fn) => frames.push(fn),
		cancel_frame: () => undefined,
		set_timer: (fn, ms) =>
		{
			sched.set(++sched_id, { fn, at: clock.now + ms });
			return sched_id;
		},
		clear_timer: (id) =>
		{
			sched.delete(id);
		},
		perf_ms: () => clock.now,
		wall_ms: () => wall.now,
		device_pixel_ratio: () => 1,
		prefers_dark: () => true,
		viewport: () => ({ w: 1000, h: 700 }),
		visible: () => true,
		copy_text: async () => undefined,
		later: (_ms, fn) =>
		{
			timers.push(fn);
		},
		go: (search) => void order.push(`go ${search}`),
		reload: () => void order.push("reload"),
		observe: (_els, fn) =>
		{
			observers.push(fn);
		},
	};

	/* 3. start, and the hands the tests use */
	const main = main_start(env);

	return {
		env, main, posts, order, urls, bodies, draws, theme_vars,
		say: (msg) => worker_on.forEach((fn) => fn(msg)),
		event: (name, data) =>
			event_on[name]?.forEach((fn) => fn({ data: JSON.stringify(data) })),
		fire: (name, e = {}) => win_on[name]?.forEach((fn) => fn(e)),
		pending_frames: () => frames.length,
		run_frame: (ts) =>
		{
			clock.now = ts;
			frames.shift()?.(ts);
		},
		drain: (max = 200) =>
		{
			let ts = 1000;
			let n = 0;

			/* a frame on the next 17 ms vsync, or else the earliest timer */
			clock.now = Math.max(clock.now, ts);
			while ((frames.length > 0 || sched.size > 0) && n < max)
			{
				if (frames.length === 0)
				{
					const [id, t] = [...sched].sort((a, b) =>
						a[1].at - b[1].at)[0];

					sched.delete(id);
					clock.now = Math.max(clock.now, t.at);
					t.fn();
					continue;
				}
				ts = Math.max(ts + 17, clock.now);
				clock.now = ts;
				frames.shift()?.(ts);
				n++;
			}
			return n;
		},
		timers: () => timers.length,
		flush_later: () =>
		{
			while (timers.length > 0)
				timers.shift()?.();
		},
		schedule_timers: () => sched.size,
		wakes: () => frames.length + sched.size,
		resize: () => observers.forEach((fn) => fn()),
		app, wall,
		by_id: (id) => page.by_id(id),
		query: page.query,
	};
}
