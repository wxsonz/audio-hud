// ui/theme: theme roles, heatmap palettes and the colour mappings built from
// them.
// Moved from hud.ts lines 35-125, 1969-1981. Contract: CONTRACT.md.
import type { t_theme_view } from "../../shared/ui_context.ts";
import type { t_store } from "../../lib/index.ts";

export type t_theme_deps =
{
	store: t_store;
	/* document.documentElement.style */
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
};

export const APP_DEFAULT: Record<string, string> = {};
export const PALETTE_NAMES: readonly string[] = [];

export function theme_create(deps: t_theme_deps): t_theme
{
	throw new Error("not built yet");
}

export function theme_hex(h: string): number[]
{
	throw new Error("not built yet");
}

export function theme_rgba(h: string, a: number): string
{
	throw new Error("not built yet");
}
