// Tests of ui/look, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { look_create } from "../../../ui/look/index.ts";
import type { t_look_file } from "../../../shared/index.ts";

/* a look over a map store; what it sends and the change calls recorded */
function make(init: Record<string, string> = {})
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

test("B2 Settings that differ are stored, not sent, and on_change runs "
	+ "once; anything else changes nothing", () =>
{
	/* 1. two that differ, one equal: one change call, nothing sent */
	const w = make({ tilt: "1", gain: "0" });

	w.look.receive(JSON.stringify({
		tilt: "0", "palette.app": "flame", gain: "0",
	}));
	assert.equal(w.data.get("tilt"), "0");
	assert.equal(w.data.get("palette.app"), "flame");
	assert.equal(w.counter.changes, 1);
	assert.deepEqual(w.sent, []);
	/* 2. the same again, other keys, long or non-string values, not JSON */
	for (const text of [
		JSON.stringify({ tilt: "0" }), JSON.stringify({ nerd: "2" }),
		JSON.stringify({ gain: 6, smooth: "x".repeat(65) }), "nope", "null",
	])
		w.look.receive(text);
	assert.equal(w.counter.changes, 1);
	assert.equal(w.data.has("nerd"), false);
	assert.equal(w.data.get("gain"), "0");
});
