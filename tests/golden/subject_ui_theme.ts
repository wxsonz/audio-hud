// The colour helpers the ui_theme golden reads. When ui/theme is built, only
// this file changes (import from ui/theme/index.ts); the golden must not.
import { load_hud_names } from "./hud_cut.ts";

export type t_ui_theme =
{
	hex: (h: string) => number[];
	rgba: (h: string, a: number) => string;
};

export function subject_ui_theme(): t_ui_theme
{
	const names = ["hex", "rgba"];

	return load_hud_names(names, names, {}) as unknown as t_ui_theme;
}
