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

test(
	"B2 When apply is called, then --bg --fg --dim --line --hot --bad " +
	"--warn --panel --selbg --selfg are set on the root, and on_change runs " +
	"once",
	() =>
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

test(
	"B3 ok(), warn(), bad() are the roles green, yellow, red; accent is " +
	"never returned for them",
	() =>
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

test(
	"B4 When the palette is theme, then the 6 stops are built from bg " +
	"surface2 blue accent yellow fg as before; viridis stays fixed",
	() =>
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

test(
	"B5 dir_rgb(0, 1) is the fg colour and dir_rgb(-1, 0) the blue role " +
	"colour; freq_rgb runs red, yellow, cyan",
	() =>
{
	const t = make_theme();

	assert.deepEqual(rounded(t.theme.dir_rgb(0, 1)), [221, 214, 203]);
	assert.deepEqual(rounded(t.theme.dir_rgb(-1, 0)), [40, 200, 255]);
	assert.deepEqual(rounded(t.theme.freq_rgb(0)), [255, 90, 74]);
	assert.deepEqual(rounded(t.theme.freq_rgb(0.5)), [255, 208, 74]);
	assert.deepEqual(rounded(t.theme.freq_rgb(1)), [40, 200, 255]);
});

test(
	"B6 When resolve gets bad JSON, then the defaults stay and nothing " +
	"throws",
	() =>
{
	const t = make_theme();

	for (const text of ["{not json", "", "null", "42"])
		t.theme.resolve(text);
	assert.equal(t.theme.roles().bg, "#0b0a0c");
	assert.equal(t.theme.bad(), "#ff5a4a");
	assert.equal(t.theme.palette_name(), "theme");
	assert.equal(t.counter.changes, 4);
});

test(
	"B7 When the scheme source changes between ghostty and app, then the " +
	"saved palette of the new source is used",
	() =>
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

/* OKLab lightness of [r, g, b] 0..255, written out here so the test does
 * not lean on the folder's own conversion */
function lightness(rgb: number[]): number
{
	const [r, g, b] = rgb.map((c) =>
	{
		const v = c / 255;

		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

	return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

/* a dark theme with a low blue and accent, a dim fg; and a light one */
const MUDDY = {
	bg: "#1e1e2e", fg: "#45475a", surface2: "#313244", blue: "#181825",
	accent: "#11111b", yellow: "#f9e2af", red: "#f38ba8", orange: "#fab387",
	magenta: "#cba6f7", cyan: "#94e2d5", green: "#a6e3a1",
};
const LIGHT = {
	bg: "#fdf6e3", fg: "#586e75", surface2: "#eee8d5", blue: "#268bd2",
	accent: "#b58900", yellow: "#b58900", red: "#dc322f", orange: "#cb4b16",
	magenta: "#d33682", cyan: "#2aa198", green: "#859900",
};

test(
	"B8 With even contrast (the default), every palette but viridis climbs " +
	"in lightness in equal steps from the background, at least 0.5 to the " +
	"lightest stop, flame to the end of the scale; as the theme, the " +
	"stops are the theme's colours; saved",
	() =>
{
	/* 1. even, on the app theme, a muddy dark one and a light one */
	const t = make_theme();

	assert.equal(t.theme.even_contrast(), true);
	for (const roles of [{}, MUDDY, LIGHT])
	{
		for (const name of folder.PALETTE_NAMES)
		{
			if (name === "stereo" || name === "viridis")
				continue;
			t.theme.set_palette(name);
			t.theme.apply(roles);
			const L = Array.from({ length: 256 },
				(_, i) => lightness(lut_at(t.theme.lut(), i)));
			const span = L[255] - L[0];
			const bg = lut_at(t.theme.lut(), 0);

			assert.deepEqual(bg, folder.theme_hex(t.theme.roles().bg), name);
			assert.ok(Math.abs(span) >= 0.5 - 0.01, `${name}: span ${span}`);
			/* the top is as light as the lightest stop: on the muddy theme
			 * its yellow, not its dim fg */
			if (roles === MUDDY && name === "theme")
			{
				const yellow = lightness(folder.theme_hex(MUDDY.yellow));

				assert.ok(Math.abs(L[255] - yellow) < 0.01, `top ${L[255]}`);
			}
			/* flame runs the whole scale: white-hot, or near black (0.1)
			 * on light */
			if (name === "flame")
				assert.ok(Math.abs(L[255] - (L[0] < 0.5 ? 1 : 0.1)) < 0.01);
			for (let i = 0; i < 256; i++)
			{
				const want = L[0] + (span * i) / 255;

				assert.ok(Math.abs(L[i] - want) < 0.02,
					`${name} step ${i}: L ${L[i].toFixed(3)} not ~${want}`);
			}
		}
	}
	/* 2. as the theme: the theme palette's blue stop (0.42) is the blue
	 * role itself, and the choice is saved for the next start */
	t.theme.set_even_contrast(false);
	t.theme.set_palette("theme");
	t.theme.apply(MUDDY);
	const at = Math.round(0.42 * 255);

	const blue = folder.theme_hex(MUDDY.blue);

	assert.ok(lut_at(t.theme.lut(), at).every((v, i) =>
		Math.abs(v - blue[i]) < 3));
	assert.ok(t.saved.size > 0);
	const again = folder.theme_create({
		store: lib_store_create("audio-hud", {
			getItem: (k) => t.saved.get(k) ?? null,
			setItem: () => undefined,
		}),
		root_style: t.root_style, prefers_dark: () => true,
		on_change: () => undefined,
	});

	assert.equal(again.even_contrast(), false);
});


test(
	"B9 reload_look() follows the store's palette and contrast, keeps the " +
	"palette for an unknown name, and writes nothing",
	() =>
{
	/* 1. the app source (no ghostty scheme), palette theme, even */
	const t = make_theme();

	t.theme.resolve(JSON.stringify({ ghostty: null, app: {} }));
	t.saved.clear();
	/* 2. another window chose flame, as the theme; then a bad name */
	const flame = make_theme();

	flame.theme.set_even_contrast(false);
	flame.theme.set_palette("flame");
	flame.theme.apply({});
	t.saved.set("audio-hud.palette.app", "flame");
	t.saved.set("audio-hud.palette.even", "0");
	t.theme.reload_look();
	assert.equal(t.theme.palette_name(), "flame");
	assert.equal(t.theme.even_contrast(), false);
	assert.deepEqual(t.theme.lut(), flame.theme.lut());
	t.saved.set("audio-hud.palette.app", "nonsense");
	t.theme.reload_look();
	assert.equal(t.theme.palette_name(), "flame");
	assert.deepEqual([...t.saved.keys()].sort(),
		["audio-hud.palette.app", "audio-hud.palette.even"]);
});
