// PROOF-3: the pure helpers of the old hud.ts that ui/faces takes over,
// as they answer today.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { rng } from "./signals.ts";
import { subject_ui_faces } from "./subject_ui_faces.ts";

const ui = subject_ui_faces();

test("pinned numeric face cells", () =>
{
	golden_check("ui_faces_cells", {
		c: [
			ui.C("M", "-23.0", "LUFS", 0), ui.C("TP", "–"),
			ui.C("x", "1", "", 3),
		],
		fl: [ui.Fl("<b>locked</b>"), ui.Fl("<i>listening</i>", 2)],
		vlen: ["", "abc", "<i>k</i> 12", "a &amp; b", "<b>x</b>&lt;"].map(
			(s) => ui.vlen(s)),
	});
});


test("pinned face packing: colsW, packFill, packRows, plan", () =>
{
	const next = rng(5);
	const cases: unknown[] = [];

	for (let i = 0; i < 40; i++)
	{
		const n = 1 + Math.floor(next() * 18);
		const lens = Array.from(
			{ length: n }, () => 3 + Math.floor(next() * 22));
		const prios = Array.from({ length: n }, () => Math.floor(next() * 4));
		const w = 80 + Math.floor(next() * 500);
		const h = 40 + Math.floor(next() * 200);
		const id = ["loud", "rhythm", "tone", "bal", "harm", "neck", "track",
			"chain", "func", "scale", "stereo"][i % 11];
		const mode = ["stack", "side", "num"][i % 3];

		cases.push({
			id, mode, prios, lens, w, h,
			cols_w: [1, 2, 3].map((c) => ui.colsW(lens, c)),
			fill: ui.packFill(lens, w, h),
			rows: ui.packRows(lens, w, 10),
			plan: ui.plan(
				id, mode, prios, lens, w, h, `${mode}|${w}|${h}|${n}`),
		});
	}
	golden_check("ui_faces_packing", cases);
});

