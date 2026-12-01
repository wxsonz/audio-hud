// The face helpers the ui_faces golden reads. When ui/faces is built, only
// this file changes (import from ui/faces/index.ts); the golden must not.
import { clamp } from "../../dsp.ts";
import { load_hud_names } from "./hud_cut.ts";

export type t_cell = { h: string; p: number };
export type t_plan =
{
	key: string; mode: string; lens: number[]; shown: number[]; cols: number;
	px: number; pic: number[]; face: number[];
};
export type t_ui_faces =
{
	C: (k: string, v: string, u?: string, p?: number) => t_cell;
	Fl: (h: string, p?: number) => t_cell;
	vlen: (html: string) => number;
	colsW: (lens: number[], c: number) => number;
	packFill: (
		lens: number[], w: number, h: number) => { cols: number; px: number };
	packRows: (lens: number[], w: number, px: number) =>
		{ cols: number; rows: number } | null;
	plan: (id: string, mode: string, prios: number[], lens: number[],
		W: number, H: number, key: string) => t_plan;
};

export function subject_ui_faces(): t_ui_faces
{
	/* the `const FLOOR = 10, CAP = 13, CHW, LH, GAP` line comes first */
	const names = [
		"C", "Fl", "vlen", "FLOOR", "MIN_PIC", "ROUND", "colsW", "packFill",
		"packRows", "plan",
	];
	const returns = [
		"C", "Fl", "vlen", "colsW", "packFill", "packRows", "plan",
	];

	return load_hud_names(names, returns, { clamp }) as unknown as t_ui_faces;
}
