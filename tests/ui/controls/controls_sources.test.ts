// Tests of ui/controls: the source picker of a window whose sources are
// fixed (B12 of its CONTRACT.md); the rest is in controls.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/controls/index.ts";
import { fake_win, fake_world } from "./controls_fakes.ts";

test("B12 fixed sources: the source picker says so and changes nothing", () =>
{
	const w = fake_world();
	const controls = folder.controls_create(w.deps);

	controls.install(fake_win().win);
	w.player.sources = { mode: "only", apps: ["spotify"] };
	w.player.locked = true;
	w.player.apps = [{ app: "Firefox", corked: false }];
	controls.key("f");
	assert.match(w.dom.picker.html(), /fixed for this window/);
	assert.ok(w.log.some((line) => line.startsWith("tip this window "
		+ "listens only to spotify: its address says so (?only=)")));
	controls.key("l");
	controls.key("Enter");
	controls.key("x");
	assert.ok(!w.log.some((line) => line.startsWith("nowplaying.set_")));
	assert.ok(!w.log.includes("layout.save"));
	controls.key("Escape");
	assert.ok(!w.dom.picker.classes.has("on"));
});
