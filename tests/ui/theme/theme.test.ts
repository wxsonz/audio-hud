// Tests of ui/theme, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/theme/index.ts";
import { lib_store_create } from "../../../lib/index.ts";
import type { t_storage } from "../../../lib/index.ts";

// a theme over fakes: the root style records its variables, the storage is
// a map, and on_change counts its calls
function make_theme(prefers_dark = false)
{
	/* 1. the fakes */
	const vars = new Map<string, string>();
	const root_style = {
		colorScheme: "",
		setProperty: (name: string, value: string) =>
		{
			vars.set(name, value);
		},
	};
	const saved = new Map<string, string>();
	const storage: t_storage = {
		getItem: (k) => saved.get(k) ?? null,
		setItem: (k, v) =>
		{
			saved.set(k, v);
		},
	};
	const counter = { changes: 0 };

	/* 2. the theme over them */
	const theme = folder.theme_create({
		store: lib_store_create("audio-hud", storage),
		root_style,
		prefers_dark: () => prefers_dark,
		on_change: () =>
		{
			counter.changes++;
		},
	});
	return { theme, vars, root_style, saved, counter };
}

// the rounded numbers of a shared scratch array, copied at once
function rounded(a: Float64Array): number[]
{
	return Array.from(a, (v) => Math.round(v));
}

// the [r, g, b] of lookup step i (0..255)
function lut_at(lut: Uint8ClampedArray, i: number): number[]
{
	return Array.from(lut.slice(i * 3, i * 3 + 3));
}

test("B1 theme_hex and theme_rgba give what the old hex and rgba gave", () =>
{
	assert.deepEqual(folder.theme_hex("#ffb23c"), [255, 178, 60]);
	assert.deepEqual(folder.theme_hex("#12"), [18, 0, 0]);
	assert.deepEqual(folder.theme_hex("zzzzzz"), [0, 0, 0]);
	assert.equal(
		folder.theme_rgba("#ffb23c", 0.35), "rgba(255,178,60,0.35)");
});

test("B2 When apply is called, then --bg --fg --dim --line --hot --bad --warn --panel --selbg --selfg are set on the root, and on_change runs once", () => // style-ok: the full contract title
{
	const t = make_theme();

	t.theme.apply({});
	assert.equal(t.vars.get("--bg"), "#0b0a0c");
	assert.equal(t.vars.get("--fg"), "#ddd6cb");
	assert.equal(t.vars.get("--dim"), "#6f6a64");
	assert.equal(t.vars.get("--line"), "#1f1d1f");
	assert.equal(t.vars.get("--hot"), "#ffb23c");
	assert.equal(t.vars.get("--bad"), "#ff5a4a");
	assert.equal(t.vars.get("--warn"), "#ffd04a");
	assert.equal(t.vars.get("--panel"), "#161517");
	assert.equal(t.vars.get("--selbg"), "#ffb23c");
	assert.equal(t.vars.get("--selfg"), "#0b0a0c");
	assert.equal(t.root_style.colorScheme, "dark");
	assert.equal(t.counter.changes, 1);
	t.theme.apply({ sel_bg: "#112233", bg: "#ffffff" });
	assert.equal(t.vars.get("--selbg"), "#112233");
	assert.equal(t.root_style.colorScheme, "light");
	assert.equal(t.counter.changes, 2);
});

test("B3 ok(), warn(), bad() are the roles green, yellow, red; accent is never returned for them", () => // style-ok: the full contract title
{
	const t = make_theme();

	assert.equal(t.theme.ok(), "#5aff6e");
	assert.equal(t.theme.warn(), "#ffd04a");
	assert.equal(t.theme.bad(), "#ff5a4a");
	t.theme.apply({
		accent: "#123456", green: "#00ff00", yellow: "#ffff00", red: "#ff0000",
	});
	assert.equal(t.theme.ok(), "#00ff00");
	assert.equal(t.theme.warn(), "#ffff00");
	assert.equal(t.theme.bad(), "#ff0000");
	assert.notEqual(t.theme.ok(), "#123456");
});

test("B4 When the palette is theme, then the 6 stops are built from bg surface2 blue accent yellow fg as before; viridis stays fixed", () => // style-ok: the full contract title
{
	const t = make_theme();

	// the lookup is rebuilt on apply only once a palette has been built
	t.theme.set_palette("theme");
	t.theme.apply({ bg: "#000000", fg: "#ffffff" });
	assert.deepEqual(lut_at(t.theme.lut(), 0), [0, 0, 0]);
	assert.deepEqual(lut_at(t.theme.lut(), 255), [255, 255, 255]);
	t.theme.set_palette("viridis");
	t.theme.apply({ bg: "#ffffff" });
	assert.deepEqual(lut_at(t.theme.lut(), 0), [10, 6, 20]);
	assert.deepEqual(lut_at(t.theme.lut(), 255), [253, 231, 37]);
});

test("B5 dir_rgb(0, 1) is the fg colour and dir_rgb(-1, 0) the blue role colour; freq_rgb runs red, yellow, cyan", () => // style-ok: the full contract title
{
	const t = make_theme();

	assert.deepEqual(rounded(t.theme.dir_rgb(0, 1)), [221, 214, 203]);
	assert.deepEqual(rounded(t.theme.dir_rgb(-1, 0)), [40, 200, 255]);
	assert.deepEqual(rounded(t.theme.freq_rgb(0)), [255, 90, 74]);
	assert.deepEqual(rounded(t.theme.freq_rgb(0.5)), [255, 208, 74]);
	assert.deepEqual(rounded(t.theme.freq_rgb(1)), [40, 200, 255]);
});

test("B6 When resolve gets bad JSON, then the defaults stay and nothing throws", () => // style-ok: the full contract title
{
	const t = make_theme();

	for (const text of ["{not json", "", "null", "42"])
		t.theme.resolve(text);
	assert.equal(t.theme.roles().bg, "#0b0a0c");
	assert.equal(t.theme.bad(), "#ff5a4a");
	assert.equal(t.theme.palette_name(), "theme");
	assert.equal(t.counter.changes, 4);
});

test("B7 When the scheme source changes between ghostty and app, then the saved palette of the new source is used", () => // style-ok: the full contract title
{
	const t = make_theme(true);
	const ghostty = JSON.stringify({
		ghostty: {
			schemes: { dark: { bg: "#000011" }, light: { bg: "#ffffff" } },
		},
	});
	const app = JSON.stringify({ app: { bg: "#101010" } });

	t.theme.resolve(ghostty);
	assert.equal(t.theme.roles().bg, "#000011");
	assert.equal(t.theme.palette_name(), "theme");
	t.theme.set_palette("magma");
	assert.equal(t.saved.get("audio-hud.palette.ghostty"), "magma");
	t.theme.resolve(app);
	assert.equal(t.theme.roles().bg, "#101010");
	assert.equal(t.theme.palette_name(), "theme");
	t.theme.set_palette("ice");
	assert.equal(t.saved.get("audio-hud.palette.app"), "ice");
	t.theme.resolve(ghostty);
	assert.equal(t.theme.palette_name(), "magma");
	t.theme.resolve(app);
	assert.equal(t.theme.palette_name(), "ice");
});

test("next_palette cycles the palette names and wraps round to theme", () =>
{
	const t = make_theme();
	const seen: string[] = [];

	for (let i = 0; i < 8; i++)
		seen.push(t.theme.next_palette());
	assert.deepEqual(seen, [
		"flame", "magma", "ice", "viridis", "spectral", "mono", "stereo",
		"theme",
	]);
});
