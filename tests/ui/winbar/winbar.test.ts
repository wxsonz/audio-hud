// Tests of ui/winbar, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { winbar_start } from "../../../ui/winbar/index.ts";
import type { t_winbar_deps } from "../../../ui/winbar/index.ts";

type t_reply = "ok" | "missing" | "broken";
type t_listener = (ev: unknown) => void;

/* a fetch that answers /win as asked; post_broken fails every POST */
function fake_fetch(reply: t_reply, calls: string[], post_broken = false)
{
	return (url: string, init?: RequestInit): Promise<{ ok: boolean }> =>
	{
		const method = init?.method ?? "GET";

		calls.push(`${method} ${url}`);
		if (method === "POST" && post_broken)
			return Promise.reject(new Error("down"));
		if (url === "/win" && reply === "broken")
			return Promise.reject(new Error("down"));
		return Promise.resolve({ ok: url !== "/win" || reply === "ok" });
	};
}

/* an element that remembers its classes and listeners */
function fake_el(classes: string[])
{
	/* 1. the listeners, then the element over them */
	const listeners = new Map<string, t_listener[]>();

	return {
		classList: { add: (c: string) => { classes.push(c); } },
		addEventListener: (type: string, fn: t_listener) =>
		{
			listeners.set(type, [...(listeners.get(type) ?? []), fn]);
		},
		fire: (type: string, ev: unknown) =>
		{
			for (const fn of listeners.get(type) ?? [])
				fn(ev);
		},
		count: (type: string) => (listeners.get(type) ?? []).length,
	};
}

function make(reply: t_reply, post_broken = false)
{
	const calls: string[] = [];
	const classes: string[] = [];
	const app = fake_el(classes);
	const lane = fake_el([]);
	const controls = fake_el([]);
	const deps: t_winbar_deps = {
		fetch: fake_fetch(reply, calls, post_broken),
		app: app as unknown as HTMLElement,
		lane: lane as unknown as HTMLElement,
		controls: controls as unknown as HTMLElement,
	};

	return { deps, calls, classes, lane, controls };
}

/* an event whose target is inside the named selectors */
function at(...names: string[])
{
	return {
		closest: (sel: string) =>
			(names.some((n) => sel.includes(n)) ? { dataset: {} } : null),
	};
}

/* a window button carrying data-w */
function button(w: string)
{
	return {
		closest: (sel: string) =>
			(sel === "[data-w]" ? { dataset: { w } } : null),
	};
}

function ev(target: unknown, button_no = 0): unknown
{
	return { button: button_no, target };
}

test("B1 When /win answers 404 (Linux), then nothing is wired and the "
	+ "result is false.", async () =>
{
	const t = make("missing");

	assert.equal(await winbar_start(t.deps), false);
	assert.deepEqual(t.calls, ["GET /win"]);
	assert.deepEqual(t.classes, []);
	assert.equal(t.lane.count("mousedown"), 0);
	assert.equal(t.lane.count("dblclick"), 0);
	assert.equal(t.controls.count("click"), 0);
});

test("B2 When it answers 200, then app gets winui, POST /win?cmd=clip "
	+ "is sent once, a left mouse-down on the lane (not on the title, "
	+ "artist or buttons) sends drag, a double-click sends max, a button "
	+ "with data-w sends that command.", async () =>
{
	const t = make("ok");

	assert.equal(await winbar_start(t.deps), true);
	assert.deepEqual(t.classes, ["winui"]);
	t.lane.fire("mousedown", ev(at(), 0));
	t.lane.fire("mousedown", ev(at("#lTitle"), 0));
	t.lane.fire("mousedown", ev(at("#lArtist"), 0));
	t.lane.fire("mousedown", ev(at("#winctl"), 0));
	t.lane.fire("mousedown", ev(at(), 2));
	t.lane.fire("dblclick", ev(at(), 0));
	t.lane.fire("dblclick", ev(at("#lTitle"), 0));
	t.controls.fire("click", ev(button("min"), 0));
	assert.deepEqual(t.calls, [
		"GET /win",
		"POST /win?cmd=clip",
		"POST /win?cmd=drag",
		"POST /win?cmd=max",
		"POST /win?cmd=min",
	]);
});

test("B3 A failing request is ignored.", async () =>
{
	const broken = make("broken");

	assert.equal(await winbar_start(broken.deps), false);
	assert.deepEqual(broken.classes, []);
	const late = make("ok", true);

	assert.equal(await winbar_start(late.deps), true);
	assert.deepEqual(late.classes, ["winui"]);
	late.lane.fire("mousedown", ev(at(), 0));
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(late.calls, [
		"GET /win",
		"POST /win?cmd=clip",
		"POST /win?cmd=drag",
	]);
});

test("B4 When it answers 200, then a press or a double-click on the menu "
	+ "button (#menuBtn in the lane) starts no drag and no maximise",
async () =>
{
	const t = make("ok");

	assert.equal(await winbar_start(t.deps), true);
	t.lane.fire("mousedown", ev(at("#menuBtn"), 0));
	t.lane.fire("dblclick", ev(at("#menuBtn"), 0));
	assert.deepEqual(t.calls, ["GET /win", "POST /win?cmd=clip"]);
});
