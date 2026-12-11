// Tests of ui/look, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { look_create } from "../../../ui/look/index.ts";
import type { t_look_file } from "../../../shared/index.ts";

/* a look over a map store; what it sends and the change calls recorded */
function make(init: Record<string, string> = {}, place = "main")
{
	/* 1. the store and the records */
	const data = new Map(Object.entries(init));
	const sent: t_look_file[] = [];
	const counter = { changes: 0 };

	/* 2. the look over them */
	const look = look_create({
		store: {
			get: (k) => data.get(k) ?? null,
			set: (k, v) => void data.set(k, v),
		},
		place,
		put: (l) => void sent.push(l),
		on_change: () =>
		{
			counter.changes++;
		},
	});

	return { look, data, sent, counter };
}

test("B1 A look key set to a new value is stored and every look key sent; "
	+ "the same value, or another key, sends nothing", () =>
{
	const w = make({ gain: "6", nerd: "2" });

	w.look.store.set("tilt", "0");
	assert.equal(w.data.get("tilt"), "0");
	assert.deepEqual(w.sent, [{ tilt: "0", gain: "6" }]);
	w.look.store.set("tilt", "0");
	w.look.store.set("nerd", "1");
	assert.equal(w.sent.length, 1);
	assert.equal(w.look.store.get("nerd"), "1");
});

test("B2 This place's settings that differ are stored, not sent, and "
	+ "on_change runs once; anything else changes nothing", () =>
{
	/* 1. two that differ, one equal: one change call, nothing sent; the
	 * other place's settings are not this page's */
	const w = make({ tilt: "1", gain: "0" }, "desk2");

	w.look.receive(JSON.stringify({
		main: { tilt: "1", smooth: "off" },
		desk2: { tilt: "0", "palette.app": "flame", gain: "0" },
	}));
	assert.equal(w.data.get("tilt"), "0");
	assert.equal(w.data.get("palette.app"), "flame");
	assert.equal(w.data.has("smooth"), false);
	assert.equal(w.counter.changes, 1);
	assert.deepEqual(w.sent, []);
	/* 2. the same again, other keys, long or non-string values, not JSON */
	for (const desk2 of [
		{ tilt: "0" }, { nerd: "2" }, { gain: 6, smooth: "x".repeat(65) }, 3,
	])
		w.look.receive(JSON.stringify({ desk2: { ...desk2 as object,
			gain: "0", tilt: "0", "palette.app": "flame" } }));
	for (const text of ["nope", "null"])
		w.look.receive(text);
	assert.equal(w.counter.changes, 1);
	assert.equal(w.data.has("nerd"), false);
	assert.equal(w.data.get("gain"), "0");
});

test("B3 places() is main, this place and the event's places, sorted; "
	+ "snapshot() is every look key the page has", () =>
{
	const w = make({ tilt: "0", nerd: "1" }, "desk2");

	assert.deepEqual(w.look.places(), ["desk2", "main"]);
	w.look.receive(JSON.stringify({ main: {}, attic: { gain: "3" } }));
	assert.deepEqual(w.look.places(), ["attic", "desk2", "main"]);
	assert.deepEqual(w.look.snapshot(), { tilt: "0" });
});

test("B4 What the page has and its place lacks is sent, once; the first "
	+ "page seeds the place, the next adopts it", () =>
{
	/* 1. the server has nothing: this page seeds main with its own */
	const a = make({ "palette.ghostty": "flame", tilt: "0", nerd: "1" });

	a.look.receive("{}");
	assert.deepEqual(a.sent, [{ "palette.ghostty": "flame", tilt: "0" }]);
	/* 2. the next event has them: nothing more */
	a.look.receive(JSON.stringify({ main: { "palette.ghostty": "flame",
		tilt: "0" } }));
	assert.equal(a.sent.length, 1);
	/* 3. another page adopts main's and sends only what main lacks */
	const b = make({ "palette.ghostty": "theme", gain: "6" });

	b.look.receive(JSON.stringify({ main: { "palette.ghostty": "flame",
		tilt: "0" } }));
	assert.equal(b.data.get("palette.ghostty"), "flame");
	assert.deepEqual(b.sent, [{ gain: "6" }]);
});

