// ui/faces: arrange each tile's numbers to fit the tile. Contract: CONTRACT.md.
// The only door into this folder; the inner files keep their helpers private.
export { faces_create } from "./faces.ts";
export type { t_faces, t_faces_deps } from "./faces.ts";
export { face_cell, face_flag } from "./faces_cells.ts";
export {
	face_cols_width, face_pack_fill, face_pack_rows, face_plan,
	face_visible_length,
} from "./faces_pack.ts";
export type { t_pack_rows, t_plan, t_plan_input } from "./faces_pack.ts";
