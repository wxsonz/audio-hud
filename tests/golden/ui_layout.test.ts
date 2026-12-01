// PROOF-3: the pure helpers of the old hud.ts that ui/layout takes over,
// as they answer today.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { subject_ui_layout } from "./subject_ui_layout.ts";

const ui = subject_ui_layout();

test("pinned layout sanitising: junk in, safe layouts out", () =>
{
	const inputs: unknown[] = [
		null, undefined, 5, "x", {}, { slots: "no" }, { name: 7, slots: [] },
		{ name: "mine", slots: [{ id: "spec", w: 2 }, { id: "spec", w: 1 }] },
		{ slots: [{ id: "zzz" }, { id: "loud", w: 99, nerd: true },
			{ id: "tone", w: "x" }, { id: "bal", w: 0.01 }, null, { w: 3 }] },
		{ slots: [
			{ id: "chain", w: -2, nerd: 0 }, { id: "harm", w: 1.25, nerd: 1 },
		] },
	];
	const out = [0, 1, 2, 3, 7].map(
		(i) => inputs.map((x) => ui.sanitize(x, i)));

	golden_check("ui_layout_sanitize", {
		defaults: ui.DEFAULT_LAYOUTS(),
		sanitized: out,
		slots: ui.mkSlots("a b", "c d"),
	});
});
