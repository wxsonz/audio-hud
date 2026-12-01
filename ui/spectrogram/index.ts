// ui/spectrogram: the column history and the scrolling heatmap canvas.
// Moved from hud.ts lines 6-9, 173-176, 256-265, 437-493, 1438-1446.
// Contract: CONTRACT.md.
import type { t_cols, t_drawer } from "../../shared/index.ts";
import type
{
	t_surface_view, t_theme_view, t_view_view,
} from "../../shared/ui_context.ts";

export type t_spectrogram_deps =
{
	canvas: HTMLCanvasElement;
	axis_canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	surface: t_surface_view;
	theme: t_theme_view;
	view: t_view_view;
};

export type t_spectrogram = t_drawer &
{
	add_columns: (cols: t_cols) => void;
	add_gap: (n: number) => void;
	resize: () => void;
	redraw: () => void;
	draw_axis: () => void;
};

export function spectrogram_create(deps: t_spectrogram_deps): t_spectrogram
{
	throw new Error("not built yet");
}
