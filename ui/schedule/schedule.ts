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
	on_screen: boolean;
};

/* the gates sit 1 ms short of the target so vsync jitter skips no frame */
const FAST_GAP_MS = 1000 / 60 - 1;
const SLOW_GAP_MS = 1000 / 30 - 1;
const HIDDEN_GAP_MS = 1000 - 1;
const DT_MAX_S = 0.25;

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
	if (st.last_frame === null)
		st.last_frame = st.deps.now_ms();
	st.handle = st.deps.request_frame((ts_ms) => schedule_frame(st, ts_ms));
}

/* dirty only what a drawer exists for and the layout shows */
function schedule_add(st: t_state, ids: string[], shown: Set<string>): boolean
{
	let added = false;

	for (const id of ids)
	{
		if (!st.known.has(id) || !shown.has(id))
			continue;
		st.dirty.add(id);
		added = true;
	}
	return added;
}

function schedule_frame(st: t_state, ts_ms: number): void
{
	const deps = st.deps;
	let shown: Set<string>;
	let dt_s = 0;
	let moving = false;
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
	if (schedule_add(st, deps.clocks(), shown))
		moving = true;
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
	/* 6. another frame only for what is left or still moving */
	st.last_frame = ts_ms;
	if (st.dirty.size > 0 || moving)
		schedule_request(st);
	else
		st.last_frame = null;
	if (drew)
		deps.on_frame(true, ts_ms);
}

function schedule_mark_all(st: t_state): void
{
	const shown = new Set(st.deps.shown());

	if (schedule_add(st, [...st.known], shown))
		schedule_request(st);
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
	st.handle = null;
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
		on_screen: true,
	};

	/* 2. the published calls */
	return {
		mark(ids: string[]): void
		{
			if (schedule_add(st, ids, new Set(deps.shown())))
				schedule_request(st);
		},
		mark_all: () => schedule_mark_all(st),
		set_on_screen: (on: boolean) => schedule_set_on_screen(st, on),
		note_visible(): void
		{
			st.on_screen = true;
			schedule_mark_all(st);
		},
		pending: () => st.handle !== null,
	};
}
