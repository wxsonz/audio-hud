// The layout helpers the ui_layout golden reads, now taken from ui/layout.
import
{
	layout_defaults, layout_make_slots, layout_sanitize,
} from "../../ui/layout/index.ts";

export type t_slot = { id: string; w: number; nerd?: boolean };
export type t_layout = { name: string; slots: t_slot[] };
export type t_ui_layout =
{
	mkSlots: (ids: string, nerd_ids?: string) => t_slot[];
	DEFAULT_LAYOUTS: () => t_layout[];
	sanitize: (l: unknown, i: number) => t_layout;
};

export function subject_ui_layout(): t_ui_layout
{
	return {
		mkSlots: layout_make_slots,
		DEFAULT_LAYOUTS: layout_defaults,
		sanitize: layout_sanitize,
	};
}
