// ui/radar: the stereo radar canvas.
// Moved from hud.ts lines 495-545, 1447-1459, 417-418, 431. Contract:
// CONTRACT.md.
import type { t_drawer } from "../../shared/index.ts";
import type
{
	t_feed_view, t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";

export type t_radar_deps =
{
	canvas: HTMLCanvasElement;
	bg_canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	feed: t_feed_view;
	view: t_view_view;
};

export type t_radar_ui = t_drawer & { resize: () => void };

export function radar_create(deps: t_radar_deps): t_radar_ui
{
	throw new Error("not built yet");
}
