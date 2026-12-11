// ui/theme: the colour state of the page. One t_theme object holds the roles,
// the palette and the colour mappings; resolve() applies a /theme reply.
import type { t_store } from "../../lib/index.ts";
import { RADAR_BANDS } from "../../shared/index.ts";
import type { t_theme_view } from "../../shared/ui_context.ts";
import {
	theme_colours_of, theme_dir_rgb, theme_freq_rgb, theme_hex, theme_rgba,
} from "./theme_colour.ts";
import type { t_colours } from "./theme_colour.ts";
import
{
	EVEN_FULL_RANGE, theme_build_lut, theme_palettes_of,
} from "./theme_palettes.ts";
import type { t_palettes } from "./theme_palettes.ts";

export type t_theme_deps =
{
	store: t_store;
	/* document.documentElement.style, passed in so the logic has no DOM */
	root_style: Pick<CSSStyleDeclaration, "setProperty" | "colorScheme">;
	prefers_dark: () => boolean;
	on_change: () => void;
};

export type t_theme = t_theme_view &
{
	apply: (roles: Record<string, string>) => void;
	resolve: (json_text: string) => void;
	next_palette: () => string;
	set_palette: (name: string) => void;
	/* even contrast (true, the default) or the palette as the theme has it;
	 * saved as palette.even */
	even_contrast: () => boolean;
	set_even_contrast: (on: boolean) => void;
	/* read the palette and the contrast from the store again (another
	 * window changed them, ui/look) and rebuild the lookup table */
	reload_look: () => void;
};

/* the /theme reply as far as this folder reads it */
type t_theme_reply =
{
	ghostty?: { schemes?: Record<string, Record<string, string>> } | null;
	app?: Record<string, string>;
};

type t_state =
{
	roles: Record<string, string>;
	colours: t_colours;
	palettes: t_palettes;
	palette_name: string;
	even: boolean;
	follow_ghostty: boolean;
	lut: Uint8ClampedArray;
	band_colors: string[];
	/* scratch of dir_rgb and freq_rgb: callers read them at once */
	dir_out: Float64Array;
	freq_out: Float64Array;
};

export const APP_DEFAULT: Record<string, string> =
{
	bg: "#0b0a0c", fg: "#ddd6cb", muted: "#6f6a64", subtle: "#9a938a",
	surface0: "#161517", surface1: "#1f1d1f", surface2: "#2c292b",
	accent: "#ffb23c", red: "#ff5a4a", orange: "#e8540a", yellow: "#ffd04a",
	green: "#5aff6e", blue: "#28c8ff", cyan: "#28c8ff", magenta: "#ff46be",
};

export const PALETTE_NAMES: readonly string[] =
[
	"theme", "flame", "magma", "ice", "viridis", "spectral", "mono", "stereo",
];

export function theme_create(deps: t_theme_deps): t_theme
{
	/* 1. the state before any reply: the app defaults, palette theme */
	const roles = { ...APP_DEFAULT };
	const s: t_state =
	{
		roles,
		colours: theme_colours_of(roles),
		palettes: theme_palettes_of(roles),
		palette_name: "theme",
		even: deps.store.get("palette.even") !== "0",
		follow_ghostty: true,
		lut: new Uint8ClampedArray(256 * 3),
		band_colors: [],
		dir_out: new Float64Array(3),
		freq_out: new Float64Array(3),
	};

	/* 2. the views the page reads and the setters, all over one state */
	return {
		roles: () => s.roles,
		ok: () => s.roles.green,
		warn: () => s.roles.yellow,
		bad: () => s.roles.red,
		rgba: (h, alpha) => theme_rgba(h, alpha),
		rgb: (name) => theme_pick(s.colours, name),
		dir_rgb: (x, y) => theme_dir_rgb(s.colours, s.dir_out, x, y),
		freq_rgb: (t) => theme_freq_rgb(s.colours, s.freq_out, t),
		band_colors: () => s.band_colors,
		lut: () => s.lut,
		palette_name: () => s.palette_name,
		apply: (reply) => theme_apply(s, deps, reply),
		resolve: (json_text) => theme_resolve(s, deps, json_text),
		next_palette: () => theme_next(s, deps),
		set_palette: (name) => theme_set_palette(s, deps, name),
		even_contrast: () => s.even,
		set_even_contrast: (on) =>
		{
			s.even = on;
			deps.store.set("palette.even", on ? "1" : "0");
			theme_build_palette(s, s.palette_name);
		},
		reload_look: () => theme_reload_look(s, deps),
	};
}

function theme_pick(
	c: t_colours, name: "bg" | "lo" | "mid" | "hi"): number[]
{
	const by_name = { bg: c.bg, lo: c.lo, mid: c.mid, hi: c.hi };

	return by_name[name];
}

/* the roles set on the root element, then the colours and the palettes */
function theme_apply(
	s: t_state, deps: t_theme_deps, reply: Record<string, string>): void
{
	/* 1. the roles, merged over the defaults */
	s.roles = { ...APP_DEFAULT, ...reply };

	/* 2. the page's CSS variables and colour scheme */
	theme_set_css(deps.root_style, s.roles);

	/* 3. the colours, then the palettes and the current one rebuilt from
	   them (the old applyTheme always ended with setPalette) */
	s.colours = theme_colours_of(s.roles);
	s.palettes = theme_palettes_of(s.roles);
	theme_build_palette(s, s.palette_name);

	/* 4. the page redraws once */
	deps.on_change();
}

function theme_set_css(
	root_style: t_theme_deps["root_style"], r: Record<string, string>): void
{
	root_style.setProperty("--bg", r.bg);
	root_style.setProperty("--fg", r.fg);
	root_style.setProperty("--dim", r.muted);
	root_style.setProperty("--line", r.surface1);
	root_style.setProperty("--hot", r.accent);
	root_style.setProperty("--bad", r.red);
	root_style.setProperty("--warn", r.yellow);
	root_style.setProperty("--panel", r.surface0);
	root_style.setProperty("--selbg", r.sel_bg || r.accent);
	root_style.setProperty("--selfg", r.sel_fg || r.bg);
	root_style.colorScheme = theme_is_dark(r.bg) ? "dark" : "light";
}

/* a dark background has a channel sum under 384 */
function theme_is_dark(bg: string): boolean
{
	const sum = theme_hex(bg).reduce((a, v) => a + v, 0);

	return sum < 384;
}

/* the lookup table and the band colours of one palette */
function theme_build_palette(s: t_state, name: string): void
{
	/* 1. the lookup table (an unknown name reads as theme); viridis is the
	 * fixed reference and already even, so it is never changed */
	s.palette_name = name;
	theme_build_lut(s.palettes[name] ?? s.palettes.theme, s.lut, {
		even: s.even && name !== "viridis",
		full: EVEN_FULL_RANGE.includes(name),
	});

	/* 2. one colour per radar band, along the frequency map */
	s.band_colors = [];
	for (let b = 0; b < RADAR_BANDS; b++)
	{
		const c = theme_freq_rgb(s.colours, s.freq_out, b / (RADAR_BANDS - 1));

		s.band_colors.push(`rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`);
	}
}

/* a /theme reply; bad JSON or a non-object reads as an empty reply */
function theme_parse_reply(json_text: string): t_theme_reply
{
	/* 1. parse, keeping the defaults when it fails */
	let parsed: unknown = {};

	try
	{
		parsed = JSON.parse(json_text || "{}");
	}
	catch
	{
		/* keep the defaults */
	}

	/* 2. only an object is a reply */
	if (typeof parsed !== "object" || parsed === null)
		return {};
	return parsed as t_theme_reply;
}

/* the scheme of the ghostty reply: single, else dark or light, else first */
function theme_pick_scheme(
	schemes: Record<string, Record<string, string>>,
	dark: boolean): Record<string, string> | undefined
{
	const by_mode = dark ? schemes.dark : schemes.light;

	return schemes.single ?? by_mode ?? Object.values(schemes)[0];
}

function theme_resolve(
	s: t_state, deps: t_theme_deps, json_text: string): void
{
	/* 1. the source: a ghostty scheme if there is one, else the app theme */
	const reply = theme_parse_reply(json_text);
	const schemes = reply.ghostty?.schemes;
	const scheme = schemes
		? theme_pick_scheme(schemes, deps.prefers_dark())
		: undefined;
	s.follow_ghostty = !!scheme;
	const roles = scheme ?? reply.app ?? {};

	/* 2. the palette saved for that source, else the "theme" palette */
	const saved = deps.store.get(theme_pal_key(s)) ?? "";
	s.palette_name = PALETTE_NAMES.includes(saved) ? saved : "theme";

	/* 3. apply the colours */
	theme_apply(s, deps, roles);
}

/* the saved palette is kept per source: palette.ghostty or palette.app */
function theme_pal_key(s: t_state): string
{
	return `palette.${s.follow_ghostty ? "ghostty" : "app"}`;
}

/* the next palette in the cycle; the page redraws after it */
function theme_next(s: t_state, deps: t_theme_deps): string
{
	const at = PALETTE_NAMES.indexOf(s.palette_name);
	const name = PALETTE_NAMES[(at + 1) % PALETTE_NAMES.length];

	theme_set_palette(s, deps, name);
	return name;
}

/* the palette of the current source and the contrast, as the store has them
 * now; an unknown palette name keeps the one in use */
function theme_reload_look(s: t_state, deps: t_theme_deps): void
{
	const saved = deps.store.get(theme_pal_key(s)) ?? "";

	s.even = deps.store.get("palette.even") !== "0";
	theme_build_palette(s,
		PALETTE_NAMES.includes(saved) ? saved : s.palette_name);
}

/* choose a palette, save it for the current source, build it */
function theme_set_palette(s: t_state, deps: t_theme_deps, name: string): void
{
	deps.store.set(theme_pal_key(s), name);
	theme_build_palette(s, name);
}
