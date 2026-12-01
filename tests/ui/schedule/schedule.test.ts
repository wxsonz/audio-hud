// Tests of ui/schedule, one per behaviour of its CONTRACT.md (PROOF-2).
// A fake frame queue is pumped by hand; drawers count their draws.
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
			return env.queue.length;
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
});

test("B2 When mark(ids) is called, then a frame draws each once at speed", () =>
{
	const rig = make_rig();

	rig.schedule.mark(["radar", "loud"]);
	assert.equal(rig.schedule.pending(), true);
	pump(rig, 1000);
	assert.deepEqual(counts(rig), [1, 1, 0]);
	/* 10 ms later both are too early: they stay dirty, a frame stays */
	rig.schedule.mark(["radar", "loud"]);
	pump(rig, 1010);
	assert.deepEqual([rig.draws.radar, rig.draws.loud], [1, 1]);
	assert.equal(rig.schedule.pending(), true);
	/* 16 ms: the fast one is due (>= 15.67), the slow one is not (< 32.3) */
	pump(rig, 1016);
	assert.deepEqual([rig.draws.radar, rig.draws.loud], [2, 1]);
	assert.equal(rig.schedule.pending(), true);
	pump(rig, 1033);
	assert.deepEqual([rig.draws.radar, rig.draws.loud], [2, 2]);
	assert.equal(rig.schedule.pending(), false);
	/* the radar dt is the time since its own last draw, 0.25 s at most */
	assert.deepEqual(rig.env.dts, [0.25, 0.016]);
});

test("B3 When hidden, then a dirty drawer draws at most once a second", () =>
{
	const rig = make_rig();

	rig.env.visible = false;
	rig.schedule.mark(["radar"]);
	pump(rig, 1000);
	rig.schedule.mark(["radar"]);
	pump(rig, 1500);
	pump(rig, 1998);
	assert.equal(rig.draws.radar, 1);
	pump(rig, 2000);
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

	/* a clock: the playhead keeps drawing until it is empty */
	rig.env.clocks = ["radar"];
	rig.schedule.mark(["radar"]);
	pump(rig, 1000);
	assert.equal(rig.schedule.pending(), true);
	pump(rig, 1020);
	assert.equal(rig.schedule.pending(), true);
	assert.equal(rig.draws.radar, 2);
	rig.env.clocks = [];
	pump(rig, 1040);
	assert.equal(rig.draws.radar, 2);
	assert.equal(rig.schedule.pending(), false);

	/* a glide: moves for two frames, then says it is done */
	rig.env.glides = [["tone"], ["tone"], []];
	rig.schedule.mark(["loud"]);
	pump(rig, 2000);
	assert.equal(rig.draws.tone, 1);
	pump(rig, 2040);
	assert.equal(rig.draws.tone, 2);
	pump(rig, 2080);
	assert.equal(rig.draws.tone, 2);
	assert.equal(rig.schedule.pending(), false);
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
	rig.schedule.mark_all();
	pump(rig, 10200);
	assert.deepEqual(counts(rig), [2, 2, 2]);
	assert.deepEqual(rig.env.frames, [100, 10200]);
});
