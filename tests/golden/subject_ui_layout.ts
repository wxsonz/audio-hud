// The layout helpers the ui_layout golden reads. When ui/layout is built, only
// this file changes (import from ui/layout/index.ts); the golden must not.
import { clamp } from "../../dsp.ts";
import { load_hud_names } from "./hud_cut.ts";

export type t_slot = { id: string; w: number; nerd?: boolean };
export type t_layout = { name: string; slots: t_slot[] };
export type t_ui_layout =
{
	mkSlots: (ids: string, nerd_ids?: string) => t_slot[];
	DEFAULT_LAYOUTS: () => t_layout[];
	sanitize: (l: unknown, i: number) => t_layout;
};

const MODULE_IDS = [
	"spec", "radar", "loud", "rhythm", "neck", "tone", "bal", "stereo", "harm",
	"func", "scale", "track", "chain",
];

export function subject_ui_layout(): t_ui_layout
{
	const DEF = Object.fromEntries(MODULE_IDS.map((id) => [id, { id }]));
	const names = ["mkSlots", "DEFAULT_LAYOUTS", "sanitize"];

	const given = { clamp, DEF };

	return load_hud_names(names, names, given) as unknown as t_ui_layout;
}
