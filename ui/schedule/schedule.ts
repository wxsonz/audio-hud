// ui/schedule: which canvas redraws when. A frame is requested only while a
// canvas is dirty or something still moves; an idle page has no frame at all.
// Moved from hud.ts 226-233, 1986-2041 (decision 007 drops idle frames).
import type { t_drawer } from "../../shared/index.ts";

export type t_schedule_deps =
{
	drawers: t_drawer[];
	/* module ids on screen now (the layout's shown ids) */
	shown: () => string[];
	/* ids that move between data updates (beat grid, bar, live chord, lane) */
	clocks: () => string[];
	/* ease the display copies; returns the ids that are still moving */
	glide: (dt_s: number) => string[];
	/* true when the spectrogram has new columns waiting */
	spec_pending: () => boolean;
	request_frame: (fn: (ts_ms: number) => void) => number;
	cancel_frame: (handle: number) => void;
	/* one-shot timer: fn runs once after ms (waits for the next due time) */
	set_timer: (fn: () => void, ms: number) => number;
	clear_timer: (id: number) => void;
	/* same time base as the frame time the request_frame callback gets */
	now_ms: () => number;
	visible: () => boolean;
	/* called once per frame that drew something, with the frame time */
	on_frame: (drew: boolean, ts_ms: number) => void;
};

export type t_schedule =
{
	mark: (ids: string[]) => void;
	mark_all: () => void;
	set_on_screen: (on: boolean) => void;
	note_visible: () => void;
	pending: () => boolean;
	/* the one timer is armed: a canvas is dirty but not due yet (tests) */
	waiting: () => boolean;
};

type t_state =
{
	deps: t_schedule_deps;
	/* ids of deps.drawers: only these can be dirty */
	known: Set<string>;
	dirty: Set<string>;
	last_draw: Map<string, number>;
	/* time of the last frame of the running chain; null = no chain */
	last_frame: number | null;
	/* the requested frame, null = none */
	handle: number | null;
	/* the one-shot timer waiting for the earliest due time, null = none */
	timer: number | null;
	/* the time (now_ms base) the armed timer is for */
	timer_at: number;
	on_screen: boolean;
};

/* the gates sit 1 ms short of the target so vsync jitter skips no frame */
const FAST_GAP_MS = 1000 / 60 - 1;
const SLOW_GAP_MS = 1000 / 30 - 1;
const HIDDEN_GAP_MS = 1000 - 1;
const DT_MAX_S = 0.25;
/*
 * The timer fires this long before a drawer is due, then asks for a frame, so
 * the frame lands on the first vsync at or after the due time. Firing at the
 * due time itself would miss that vsync (timer jitter) and cost a whole extra
 * vsync, which on a 190 Hz panel is 47 fps instead of 60. Inside this window
 * frames are requested as before (at most one or two).
 */
const LEAD_MS = 4;

function schedule_gap(drawer: t_drawer, hidden: boolean): number
{
	if (hidden)
		return HIDDEN_GAP_MS;
	if (drawer.speed === "fast")
		return FAST_GAP_MS;
	return SLOW_GAP_MS;
}

/* ask for one frame unless one is pending or the window is off screen */
function schedule_request(st: t_state): void
{
	if (!st.on_screen || st.handle !== null)
		return;
	if (st.timer !== null)
		st.deps.clear_timer(st.timer);
	st.timer = null;
	if (st.last_frame === null)
		st.last_frame = st.deps.now_ms();
	st.handle = st.deps.request_frame((ts_ms) => schedule_frame(st, ts_ms));
}

/* when a drawer may draw next: at once if it never drew */
function schedule_due(st: t_state, drawer: t_drawer): number
{
	const last = st.last_draw.get(drawer.id);

	if (last === undefined)
		return st.deps.now_ms();
	return last + schedule_gap(drawer, !st.deps.visible());
}

/* arm the one timer for at_ms, unless one for the same or an earlier time is */
function schedule_arm(st: t_state, at_ms: number, wait_ms: number): void
{
	/* 1. an earlier timer already covers it; a later one gives way */
	if (st.timer !== null && st.timer_at <= at_ms)
		return;
	if (st.timer !== null)
		st.deps.clear_timer(st.timer);
	if (st.last_frame === null)
		st.last_frame = st.deps.now_ms();
	/* 2. when it fires it only asks for the frame */
	st.timer_at = at_ms;
	st.timer = st.deps.set_timer(() =>
	{
		st.timer = null;
		schedule_request(st);
	}, wait_ms);
}

/*
 * Make sure a frame is requested in time for `at_ms`: now when it is due or
 * within LEAD_MS of it, else one timer to LEAD_MS before it (the earliest of
 * what waits). Not a loop: each timer is armed from a frame or a mark, and
 * fires once.
 */
function schedule_wake(st: t_state, at_ms: number): void
{
	const wait_ms = Math.ceil(at_ms - LEAD_MS - st.deps.now_ms());

	if (!st.on_screen || st.handle !== null)
		return;
	if (wait_ms <= 0)
		schedule_request(st);
	else
		schedule_arm(st, at_ms, wait_ms);
}

/* wake for the earliest due time of the drawers with these ids */
function schedule_wake_for(st: t_state, ids: Set<string>): void
{
	let at_ms = Infinity;

	for (const drawer of st.deps.drawers)
	{
		if (ids.has(drawer.id))
			at_ms = Math.min(at_ms, schedule_due(st, drawer));
	}
	if (at_ms !== Infinity)
		schedule_wake(st, at_ms);
}

/* dirty only what a drawer exists for and the layout shows; returns those */
function schedule_add(
	st: t_state, ids: string[], shown: Set<string>): Set<string>
{
	const added = new Set<string>();

	for (const id of ids)
	{
		if (!st.known.has(id) || !shown.has(id))
			continue;
		st.dirty.add(id);
		added.add(id);
	}
	return added;
}

function schedule_frame(st: t_state, ts_ms: number): void
{
	const deps = st.deps;
	let shown: Set<string>;
	let dt_s = 0;
	let moving: Set<string>;
	let drew = false;
	let hidden = false;

	st.handle = null;
	if (!st.on_screen)
	{
		st.last_frame = null;
		return;
	}
	/* 1. what the layout shows now */
	shown = new Set(deps.shown());
	/* 2. glides and clocks mark again while they move */
	if (st.last_frame !== null)
		dt_s = Math.min(DT_MAX_S, Math.max(0, ts_ms - st.last_frame) / 1000);
	moving = schedule_add(st, deps.glide(dt_s), shown);
	for (const id of schedule_add(st, deps.clocks(), shown))
		moving.add(id);
	/* 3. new spectrogram columns */
	schedule_add(st, deps.spec_pending() ? ["spec"] : [], shown);
	/* 4. drawers that are not shown leave the dirty set */
	for (const id of [...st.dirty])
	{
		if (!shown.has(id))
			st.dirty.delete(id);
	}
	/* 5. draw each dirty drawer that is due, once */
	hidden = !deps.visible();
	for (const drawer of deps.drawers)
	{
		const last = st.last_draw.get(drawer.id);

		if (!st.dirty.has(drawer.id))
			continue;
		if (last !== undefined && ts_ms - last < schedule_gap(drawer, hidden))
			continue;
		st.dirty.delete(drawer.id);
		st.last_draw.set(drawer.id, ts_ms);
		if (last === undefined)
			drawer.draw(ts_ms, DT_MAX_S);
		else
			drawer.draw(ts_ms, Math.min(DT_MAX_S, (ts_ms - last) / 1000));
		drew = true;
	}
	/* 6. the next frame only for what is left or still moves, and only when
	 * the first of them is due: a timer waits for that, not the vsync */
	st.last_frame = ts_ms;
	for (const id of st.dirty)
		moving.add(id);
	if (moving.size > 0)
		schedule_wake_for(st, moving);
	else
		st.last_frame = null;
	if (drew)
		deps.on_frame(true, ts_ms);
}

function schedule_mark_all(st: t_state): void
{
	const shown = new Set(st.deps.shown());

	const added = schedule_add(st, [...st.known], shown);

	if (added.size > 0)
		schedule_wake_for(st, added);
}

function schedule_set_on_screen(st: t_state, on: boolean): void
{
	st.on_screen = on;
	if (on)
	{
		schedule_mark_all(st);
		return;
	}
	if (st.handle !== null)
		st.deps.cancel_frame(st.handle);
	if (st.timer !== null)
		st.deps.clear_timer(st.timer);
	st.handle = null;
	st.timer = null;
	st.last_frame = null;
}

export function schedule_create(deps: t_schedule_deps): t_schedule
{
	/* 1. the state: dirty set, last-draw times, frame handle */
	const st: t_state =
	{
		deps,
		known: new Set(deps.drawers.map((d) => d.id)),
		dirty: new Set(),
		last_draw: new Map(),
		last_frame: null,
		handle: null,
		timer: null,
		timer_at: 0,
		on_screen: true,
	};

	/* 2. the published calls */
	return {
		mark(ids: string[]): void
		{
			const added = schedule_add(st, ids, new Set(deps.shown()));

			if (added.size > 0)
				schedule_wake_for(st, added);
		},
		mark_all: () => schedule_mark_all(st),
		set_on_screen: (on: boolean) => schedule_set_on_screen(st, on),
		note_visible(): void
		{
			st.on_screen = true;
			schedule_mark_all(st);
		},
		pending: () => st.handle !== null,
		waiting: () => st.timer !== null,
	};
}
