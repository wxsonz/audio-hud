// Tests of ui/schedule, one per behaviour of its CONTRACT.md (PROOF-2).
// A fake frame queue and a fake one-shot timer are pumped by hand (or by a
// fake vsync); drawers count their draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule_create } from "../../../ui/schedule/index.ts";
import type { t_speed } from "../../../shared/index.ts";

type t_rig = ReturnType<typeof make_rig>;

/* three drawers: radar fast, loud and tone slow; env drives the fakes */
function make_rig()
{
	/* 1. the fake world the tests turn the knobs of */
	const env = {
		shown: ["radar", "loud", "tone"],
		clocks: [] as string[],
		glides: [] as string[][],
		spec_pending: false,
		visible: true,
		now: 0,
		queue: [] as ((ts: number) => void)[],
		cancelled: 0,
		/* the one-shot timers, by id; at = the time (env.now base) they fire */
		timers: new Map<number, { fn: () => void; at: number }>(),
		timer_id: 0,
		timers_set: 0,
		frames_requested: 0,
		frames: [] as number[],
		dts: [] as number[],
	};
	/* 2. drawers that count their draws */
	const draws: Record<string, number> = { radar: 0, loud: 0, tone: 0 };
	const speeds: Record<string, t_speed> = {
		radar: "fast",
		loud: "slow",
		tone: "slow",
	};
	const drawers = Object.keys(draws).map((id) => ({
		id,
		speed: speeds[id],
		draw: (_now_ms: number, dt_s: number): void =>
		{
			draws[id]++;
			if (id === "radar")
				env.dts.push(dt_s);
		},
		readout: (): string => "",
	}));
	/* 3. the schedule under test */
	const schedule = schedule_create({
		drawers,
		shown: () => env.shown,
		clocks: () => env.clocks,
		glide: () => env.glides.shift() ?? [],
		spec_pending: () => env.spec_pending,
		request_frame: (fn) =>
		{
			env.queue.push(fn);
			env.frames_requested++;
			return env.queue.length;
		},
		set_timer: (fn, ms) =>
		{
			env.timers.set(++env.timer_id, { fn, at: env.now + ms });
			env.timers_set++;
			return env.timer_id;
		},
		clear_timer: (id) =>
		{
			env.timers.delete(id);
		},
		cancel_frame: () =>
		{
			env.cancelled++;
			env.queue.length = 0;
		},
		now_ms: () => env.now,
		visible: () => env.visible,
		on_frame: (_drew, ts) =>
		{
			env.frames.push(ts);
		},
	});

	return { env, draws, schedule };
}

/* draw counts of radar, loud and tone */
function counts(rig: t_rig): number[]
{
	return [rig.draws.radar, rig.draws.loud, rig.draws.tone];
}

/* the time the armed timer fires at, null = none armed */
function timer_at(rig: t_rig): number | null
{
	const ats = [...rig.env.timers.values()].map((t) => t.at);

	return ats.length === 0 ? null : Math.min(...ats);
}

/*
 * A panel of `hz` vsyncs from `from` to `to` (ms): at each vsync the timers
 * that are due fire first, then the requested frame (if any) runs, as a
 * browser does. Returns the number of vsyncs.
 */
function vsync_run(rig: t_rig, from: number, to: number, hz: number): number
{
	let n = 0;

	/* 1. each vsync: the due timers, then the requested frame */
	for (let t = from; t <= to; t += 1000 / hz)
	{
		rig.env.now = t;
		for (const [id, timer] of [...rig.env.timers])
		{
			if (timer.at > t)
				continue;
			rig.env.timers.delete(id);
			timer.fn();
		}
		rig.env.queue.shift()?.(t);
		n++;
	}
	return n;
}

/* run the one requested frame at time ts; false when none was requested */
function pump(rig: t_rig, ts: number): boolean
{
	const fn = rig.env.queue.shift();

	if (fn === undefined)
		return false;
	rig.env.now = ts;
	fn(ts);
	return true;
}

test("B1 When nothing is dirty or moving, then no frame is requested", () =>
{
	const rig = make_rig();

	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.env.queue.length, 0);
	rig.schedule.mark(["radar"]);
	assert.equal(pump(rig, 100), true);
	/* drawn, clean, no clock, no glide: the chain ends */
	assert.equal(rig.schedule.pending(), false);
	assert.equal(pump(rig, 200), false);
	assert.equal(rig.draws.radar, 1);
	/* and no timer either: idle costs zero (decision 007) */
	assert.equal(rig.schedule.waiting(), false);
	assert.equal(rig.env.timers_set, 0);
	assert.equal(vsync_run(rig, 300, 5000, 190) > 800, true);
	assert.equal(rig.env.frames_requested, 1);
});

test("B2 When mark(ids) is called, then a frame draws each once at speed",
	() =>
{
	const rig = make_rig();

	rig.schedule.mark(["radar", "loud"]);
	assert.equal(rig.schedule.pending(), true);
	pump(rig, 1000);
	assert.deepEqual(counts(rig), [1, 1, 0]);
	/* 10 ms later both are too early: they stay dirty, no frame is requested
	 * now, one timer waits until 4 ms before the first due time (radar) */
	rig.env.now = 1010;
	rig.schedule.mark(["radar", "loud"]);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.schedule.waiting(), true);
	assert.equal(rig.env.timers.size, 1);
	assert.equal(timer_at(rig), 1012);
	/* the timer fires and its frame finds radar 12 ms old: not due, and so
	 * close to due that the frame is asked for again at once */
	vsync_run(rig, 1012, 1012, 1);
	assert.deepEqual([rig.draws.radar, rig.draws.loud], [1, 1]);
	assert.equal(rig.schedule.pending(), true);
	/* 16 ms: the fast one is due (>= 15.67), the slow one is not (< 32.3) */
	pump(rig, 1016);
	assert.deepEqual([rig.draws.radar, rig.draws.loud], [2, 1]);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(timer_at(rig), 1029, "loud waits for its own due time");
	vsync_run(rig, 1029, 1029, 1);
	pump(rig, 1034);
	assert.deepEqual([rig.draws.radar, rig.draws.loud], [2, 2]);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.schedule.waiting(), false);
	/* the radar dt is the time since its own last draw, 0.25 s at most */
	assert.deepEqual(rig.env.dts, [0.25, 0.016]);
});

test("B2 A mark that is due earlier than the armed timer re-arms it", () =>
{
	const rig = make_rig();

	rig.schedule.mark(["loud"]);
	pump(rig, 1000);
	rig.env.now = 1005;
	rig.schedule.mark(["loud"]);
	assert.equal(timer_at(rig), 1029, "slow: due 1032.3, minus the lead");
	/* a canvas that never drew is due at once: a frame replaces the timer */
	rig.schedule.mark(["tone"]);
	assert.equal(rig.schedule.pending(), true);
	assert.equal(rig.schedule.waiting(), false);
	assert.equal(rig.env.timers.size, 0);
	/* a later mark does not move an earlier timer */
	pump(rig, 1006);
	assert.equal(timer_at(rig), 1029);
	rig.schedule.mark(["radar"]);
	assert.equal(rig.schedule.pending(), true, "radar never drew: due now");
	assert.equal(rig.env.timers.size, 0);
});

test("B2 When playing at 60 fps on a 190 Hz panel, then frames follow "
	+ "draws, not vsyncs", () =>
{
	const rig = make_rig();
	const seconds = 5;

	/* the playhead clock re-marks radar every frame, as a playing page does */
	rig.env.clocks = ["radar"];
	rig.schedule.mark(["radar"]);
	const vsyncs = vsync_run(rig, 1000, 1000 + seconds * 1000, 190);

	assert.ok(vsyncs > 940);
	const fps = rig.draws.radar / seconds;

	assert.ok(fps > 55 && fps <= 64, `radar draws near 60 fps (${fps})`);
	/* before: one frame per vsync, 190 a second; now one per draw */
	assert.ok(rig.env.frames_requested <= rig.draws.radar + 1,
		`frames ${rig.env.frames_requested} vs draws ${rig.draws.radar}`);
	assert.ok(rig.env.frames_requested / seconds < 70);
	/* one timer at a time, never a pile of them */
	assert.ok(rig.env.timers.size <= 1);
});

test("B2 When slow tiles move on a 190 Hz panel, then they draw at 30 fps",
	() =>
{
	const rig = make_rig();
	const seconds = 4;

	rig.env.clocks = ["loud"];
	rig.schedule.mark(["loud"]);
	vsync_run(rig, 1000, 1000 + seconds * 1000, 190);
	const fps = rig.draws.loud / seconds;

	/* 7 vsyncs (36.8 ms) is the first one past the 32.3 ms gate: 27 fps, as
	 * a frame on every vsync gave */
	assert.ok(fps > 25 && fps <= 32, `loud draws near 30 fps (${fps})`);
	/* the vsync before the due time is a wasted frame at most: two per draw,
	 * not one per vsync (190 a second) */
	assert.ok(rig.env.frames_requested <= 2 * rig.draws.loud + 2,
		`frames ${rig.env.frames_requested} vs draws ${rig.draws.loud}`);
});

test("B3 When hidden, then a dirty drawer draws at most once a second", () =>
{
	const rig = make_rig();

	rig.env.visible = false;
	rig.schedule.mark(["radar"]);
	pump(rig, 1000);
	rig.env.now = 1500;
	rig.schedule.mark(["radar"]);
	/* not due for a second: one timer to 1995 (due 1999), no frame between */
	assert.equal(rig.schedule.pending(), false);
	assert.equal(timer_at(rig), 1995);
	vsync_run(rig, 1500, 1998, 190);
	assert.equal(rig.draws.radar, 1);
	assert.equal(rig.env.frames_requested, 1);
	vsync_run(rig, 1999, 2010, 190);
	assert.equal(rig.draws.radar, 2);
});

test("B4 When set_on_screen(false) is called, then no frame runs", () =>
{
	const rig = make_rig();

	rig.schedule.mark(["radar"]);
	rig.schedule.set_on_screen(false);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.env.cancelled, 1);
	rig.schedule.mark(["loud"]);
	rig.schedule.mark_all();
	assert.equal(rig.schedule.pending(), false);
	assert.equal(pump(rig, 100), false);
	assert.equal(rig.draws.radar + rig.draws.loud + rig.draws.tone, 0);
	/* a timer that waits for a due time goes too */
	rig.schedule.set_on_screen(true);
	pump(rig, 150);
	rig.env.now = 160;
	rig.schedule.mark(["radar"]);
	assert.equal(rig.schedule.waiting(), true);
	rig.schedule.set_on_screen(false);
	assert.equal(rig.schedule.waiting(), false);
	assert.equal(rig.env.timers.size, 0);
	rig.draws.radar = rig.draws.loud = rig.draws.tone = 0;
	rig.env.now = 1000;
	rig.schedule.set_on_screen(true);
	assert.equal(rig.schedule.pending(), true);
	pump(rig, 200);
	assert.deepEqual(counts(rig), [1, 1, 1]);
	assert.equal(pump(rig, 300), false);
});

test("B5 When note_visible() is called off screen, then it draws again", () =>
{
	const rig = make_rig();

	rig.schedule.set_on_screen(false);
	assert.equal(rig.schedule.pending(), false);
	rig.schedule.note_visible();
	assert.equal(rig.schedule.pending(), true);
	pump(rig, 100);
	assert.deepEqual(counts(rig), [1, 1, 1]);
	assert.equal(rig.schedule.pending(), false);
});

test("B6 While clocks or glide return ids, frames go on; then stop", () =>
{
	const rig = make_rig();

	/* a clock: the playhead keeps drawing until it is empty; between draws one
	 * timer waits, there is no frame on the vsyncs in between */
	rig.env.clocks = ["radar"];
	rig.schedule.mark(["radar"]);
	pump(rig, 1000);
	assert.equal(rig.draws.radar, 1);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.schedule.waiting(), true);
	vsync_run(rig, 1005, 1011, 190);
	assert.equal(rig.env.frames_requested, 1, "no frame before the lead");
	vsync_run(rig, 1016, 1021, 190);
	assert.equal(rig.draws.radar, 2);
	assert.equal(rig.schedule.waiting(), true);
	rig.env.clocks = [];
	vsync_run(rig, 1032, 1050, 190);
	/* the last frame found the clock empty and nothing dirty: the chain ends */
	assert.equal(rig.draws.radar, 2);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.schedule.waiting(), false);

	/* a glide: moves for two frames, then says it is done */
	rig.env.glides = [["tone"], ["tone"], []];
	rig.schedule.mark(["loud"]);
	pump(rig, 2000);
	assert.equal(rig.draws.tone, 1);
	vsync_run(rig, 2005, 2045, 190);
	assert.equal(rig.draws.tone, 2);
	vsync_run(rig, 2050, 2200, 190);
	assert.equal(rig.draws.tone, 2);
	assert.equal(rig.schedule.pending(), false);
	assert.equal(rig.schedule.waiting(), false);
});

test("B7 When a drawer is not shown, then it leaves the dirty set", () =>
{
	const rig = make_rig();

	rig.env.shown = ["radar"];
	rig.schedule.mark(["loud", "tone"]);
	assert.equal(rig.schedule.pending(), false);
	rig.schedule.mark(["radar", "loud"]);
	rig.env.shown = [];
	pump(rig, 100);
	assert.equal(rig.draws.radar, 0);
	assert.equal(rig.schedule.pending(), false);
	/* layout change: all shown again */
	rig.env.shown = ["radar", "loud", "tone"];
	rig.schedule.mark_all();
	pump(rig, 200);
	assert.deepEqual(counts(rig), [1, 1, 1]);
});

test("B8 When mark_all is called, then all redraw, never on a timer", () =>
{
	const rig = make_rig();

	rig.schedule.mark_all();
	pump(rig, 100);
	assert.deepEqual(counts(rig), [1, 1, 1]);
	/* ten seconds of nothing: no frame, no draw */
	assert.equal(rig.schedule.pending(), false);
	assert.equal(pump(rig, 10100), false);
	assert.deepEqual(counts(rig), [1, 1, 1]);
	assert.equal(rig.env.timers_set, 0, "nothing was dirty: no timer either");
	rig.env.now = 10150;
	rig.schedule.mark_all();
	pump(rig, 10200);
	assert.deepEqual(counts(rig), [2, 2, 2]);
	assert.deepEqual(rig.env.frames, [100, 10200]);
});
