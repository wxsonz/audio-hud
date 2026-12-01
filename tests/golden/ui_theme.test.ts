// PROOF-3: the pure helpers of the old hud.ts that ui/theme takes over,
// as they answer today.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { subject_ui_theme } from "./subject_ui_theme.ts";

const ui = subject_ui_theme();

test("pinned colour helpers: hex, rgba", () =>
{
	const inputs = [
		"#000000", "#ffb23c", "#FFF", "#0b0a0c", "", "#12", "zzzzzz",
	];

	golden_check("ui_theme", {
		hex: inputs.map((h) => ui.hex(h)),
		rgba: inputs.map((h) => ui.rgba(h, 0.35)),
	});
});

