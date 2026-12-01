// ui/surface: pixel ratio, font, canvas fitting and shared drawing helpers.
// Moved from hud.ts lines 398-406, 568-572, 689-697. Contract: CONTRACT.md.
import type
{
	t_surface_view, t_theme_view,
} from "../../shared/ui_context.ts";

export type t_surface_deps =
{
	device_pixel_ratio: () => number;
	theme: t_theme_view;
};

export type t_surface = t_surface_view & { update: () => boolean };

export function surface_create(deps: t_surface_deps): t_surface
{
	throw new Error("not built yet");
}
