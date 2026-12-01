// The face helpers the ui_faces golden reads, now from ui/faces/index.ts.
// The golden test and its data do not change.
import
{
	face_cell, face_cols_width, face_flag, face_pack_fill, face_pack_rows,
	face_plan, face_visible_length,
} from "../../ui/faces/index.ts";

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
	return {
		C: face_cell,
		Fl: face_flag,
		vlen: face_visible_length,
		colsW: face_cols_width,
		packFill: face_pack_fill,
		packRows: face_pack_rows,
		plan: (id, mode, prios, lens, W, H, key) =>
			face_plan({ id, mode, prios, lens, w: W, h: H, key }),
	};
}
