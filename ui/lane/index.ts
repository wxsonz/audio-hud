// ui/lane: the track lane canvas, its per-track arrays, ghost and text.
// Contract: CONTRACT.md. The only door into this folder.
export { lane_create } from "./lane.ts";
export { lane_text } from "./lane_text.ts";
export type {
	t_lane_deps, t_lane_text, t_lane_text_input, t_lane_ui,
} from "./lane_types.ts";
