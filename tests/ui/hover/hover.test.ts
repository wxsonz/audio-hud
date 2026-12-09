// Tests of ui/hover, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/hover/index.ts";

/* a tooltip element that records its text and its placement */
type t_fake_tip =
{
	textContent: string;
	style: { display: string; left: string; top: string };
	offsetWidth: number;
	offsetHeight: number;
};

function fake_tip(w: number, h: number): t_fake_tip
{
	return {
		textContent: "",
		style: { display: "", left: "", top: "" },
		offsetWidth: w,
		offsetHeight: h,
	};
}

/* an area element: its listeners are kept so a test can fire events at it */
function fake_area()
{
	/* 1. the listeners by event type, then the element and the firing */
	const listeners = new Map<string, ((e: unknown) => void)[]>();
	const el = {
		addEventListener: (type: string, fn: (e: unknown) => void) =>
		{
			listeners.set(type, [...(listeners.get(type) ?? []), fn]);
		},
	} as unknown as HTMLElement;
	const fire = (type: string, e: unknown) =>
	{
		for (const fn of listeners.get(type) ?? [])
			fn(e);
	};

	return { el, fire };
}

/* a .mod (or the lane) under the pointer, by id and data-m */
function fake_module(id: string, m: string | undefined): HTMLElement
{
	return { id, dataset: { m } } as unknown as HTMLElement;
}

/* a mouse event whose target finds `under` for any selector */
function move_event(x: number, y: number, under: HTMLElement | null)
{
	return { clientX: x, clientY: y, target: { closest: () => under } };
}

/* a canvas whose top-left corner is at (left, top) on screen */
function fake_canvas_at(left: number, top: number): HTMLCanvasElement
{
	return {
		getBoundingClientRect: () => ({ left, top }),
	} as unknown as HTMLCanvasElement;
}

type t_env =
{
	dpr?: number;
	viewport?: { w: number; h: number };
	readouts?: Record<string, (x: number, y: number) => string>;
	canvas_of?: (id: string, el: HTMLElement) => HTMLCanvasElement | null;
};

/* a hover over a fake tip of the given size; env sets the world it sees */
function make_hover(env: t_env = {}, size: [number, number] = [100, 20])
{
	const main = fake_area();
	const lane = fake_area();
	const tip = fake_tip(size[0], size[1]);
	const hover = folder.hover_create({
		tip: tip as unknown as HTMLElement,
		areas: [main.el, lane.el],
		readouts: env.readouts ?? {},
		canvas_of: env.canvas_of ?? (() => fake_canvas_at(0, 0)),
		dpr: () => env.dpr ?? 1,
		viewport: () => env.viewport ?? { w: 1000, h: 800 },
	});

	return { hover, tip, main, lane };
}

test("B1 When the pointer moves over a .mod or the lane, then the "
	+ "module's readout is asked with the pointer position in device "
	+ "pixels relative to that module's canvas, and the answer is shown "
	+ "near the pointer.", () =>
{
	const asked: [string, number, number][] = [];
	const canvases: string[] = [];
	const { main, lane, tip } = make_hover({
		dpr: 2,
		canvas_of: (id) =>
		{
			canvases.push(id);
			return fake_canvas_at(10, 20);
		},
		readouts: {
			spec: (x, y) =>
			{
				asked.push(["spec", x, y]);
				return "440 Hz";
			},
			lane: (x, y) =>
			{
				asked.push(["lane", x, y]);
				return "lane text";
			},
		},
	});

	main.fire("mousemove", move_event(110, 70, fake_module("", "spec")));
	assert.deepEqual(asked, [["spec", 200, 100]]);
	assert.deepEqual(canvases, ["spec"]);
	assert.equal(tip.textContent, "440 Hz");
	assert.equal(tip.style.display, "block");
	assert.equal(tip.style.left, "124px");
	assert.equal(tip.style.top, "44px");

	const lane_under = fake_module("lane", undefined);

	lane.fire("mousemove", move_event(110, 70, lane_under));
	assert.deepEqual(asked[1], ["lane", 200, 100]);
	assert.equal(tip.textContent, "lane text");
});

test("B2 When the text is empty, then the tooltip is hidden.", () =>
{
	const { hover, tip } = make_hover();

	hover.show("hello", 50, 50);
	assert.equal(hover.visible(), true);
	assert.equal(tip.style.display, "block");

	hover.show("", 50, 50);
	assert.equal(hover.visible(), false);
	assert.equal(tip.style.display, "none");
});

test("B3 The tooltip sits 14 px right and above the pointer; when it "
	+ "would leave the window it flips left or below; it never goes off "
	+ "the top-left.", () =>
{
	/* 1. the normal place: 14 px right, 6 px above the 20 px tip */
	const normal = make_hover();

	normal.hover.show("x", 200, 300);
	assert.equal(normal.tip.style.left, "214px");
	assert.equal(normal.tip.style.top, "274px");

	/* 2. too close to the right edge: flips to the left of the pointer */
	const right = make_hover({ viewport: { w: 1000, h: 800 } });

	right.hover.show("x", 950, 300);
	assert.equal(right.tip.style.left, "836px");
	assert.equal(right.tip.style.top, "274px");

	/* 3. too close to the top: goes below the pointer instead */
	const top = make_hover();

	top.hover.show("x", 200, 10);
	assert.equal(top.tip.style.left, "214px");
	assert.equal(top.tip.style.top, "26px");

	/* 4. flipping left would leave the left edge: clamped to 2 px */
	const clamped = make_hover({ viewport: { w: 120, h: 800 } });

	clamped.hover.show("x", 110, 300);
	assert.equal(clamped.tip.style.left, "2px");

	/* 5. the top-left corner is never passed */
	const corner = make_hover();

	corner.hover.show("x", 0, 0);
	assert.equal(corner.tip.style.left, "14px");
	assert.equal(corner.tip.style.top, "16px");
});

test("B4 When the pointer leaves the areas, then the tooltip hides.", () =>
{
	const { hover, main, tip } = make_hover({
		readouts: { spec: () => "440 Hz" },
	});

	main.fire("mousemove", move_event(110, 70, fake_module("", "spec")));
	assert.equal(hover.visible(), true);

	main.fire("mouseleave", {});
	assert.equal(hover.visible(), false);
	assert.equal(tip.style.display, "none");
});

test("B5 refresh() does nothing when the tooltip is hidden (the stats "
	+ "loop calls it at 10 Hz).", () =>
{
	let asks = 0;
	const { hover, main, tip } = make_hover({
		readouts: {
			spec: () =>
			{
				asks += 1;
				return `reading ${asks}`;
			},
		},
	});

	/* 1. hidden at the start: refresh asks nothing */
	hover.refresh();
	assert.equal(asks, 0);
	assert.equal(hover.visible(), false);

	/* 2. visible: refresh asks again with the last pointer position */
	main.fire("mousemove", move_event(110, 70, fake_module("", "spec")));
	assert.equal(asks, 1);
	hover.refresh();
	assert.equal(asks, 2);
	assert.equal(tip.textContent, "reading 2");

	/* 3. hidden again by leaving: refresh asks nothing more */
	main.fire("mouseleave", {});
	hover.refresh();
	assert.equal(asks, 2);
});

test("B6 When the tooltip shows a tip of the controls, then refresh() "
	+ "leaves it until it is hidden or the pointer moves", () =>
{
	let asks = 0;
	const { hover, main, tip } = make_hover({
		readouts: {
			spec: () =>
			{
				asks += 1;
				return `reading ${asks}`;
			},
		},
	});

	/* 1. the pointer was over a module, then the controls show a tip */
	main.fire("mousemove", move_event(110, 70, fake_module("", "spec")));
	hover.show("layout 2: theory", 500, 40);
	hover.refresh();
	assert.equal(tip.textContent, "layout 2: theory");
	assert.equal(asks, 1);
	/* 2. the pointer moves: the readout is back, and refresh follows it */
	main.fire("mousemove", move_event(111, 70, fake_module("", "spec")));
	hover.refresh();
	assert.equal(tip.textContent, "reading 3");
});

test("B7 While paused, a pointer move or leave changes nothing and refresh "
	+ "asks nothing; a tip shown with show stays", () =>
{
	let asks = 0;
	const { hover, main, tip } = make_hover({
		readouts: {
			spec: () =>
			{
				asks += 1;
				return `reading ${asks}`;
			},
		},
	});

	/* 1. paused (a module is carried): the label of the drag shows */
	main.fire("mousemove", move_event(110, 70, fake_module("", "spec")));
	assert.equal(asks, 1);
	hover.pause(true);
	hover.show("loudness ⇄ tone", 500, 40);
	main.fire("mousemove", move_event(120, 70, fake_module("", "spec")));
	main.fire("mouseleave", {});
	hover.refresh();
	assert.equal(asks, 1);
	assert.equal(tip.textContent, "loudness ⇄ tone");
	assert.ok(hover.visible());
	/* 2. unpaused: the pointer asks again */
	hover.pause(false);
	main.fire("mousemove", move_event(121, 70, fake_module("", "spec")));
	assert.equal(asks, 2);
});
