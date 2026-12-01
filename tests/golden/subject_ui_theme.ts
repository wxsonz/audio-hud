// The colour helpers the ui_theme golden reads, from ui/theme/index.ts. The
// golden itself (ui_theme.test.ts and its data) is unchanged.
import { theme_hex, theme_rgba } from "../../ui/theme/index.ts";

export type t_ui_theme =
{
	hex: (h: string) => number[];
	rgba: (h: string, a: number) => string;
};

export function subject_ui_theme(): t_ui_theme
{
	return { hex: theme_hex, rgba: theme_rgba };
}
