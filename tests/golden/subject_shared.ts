// The constants and tables the shared golden reads. When shared/ is built,
// only this file changes (point it at shared/index.ts); the golden must not.
import * as old from "../../dsp.ts";

export const subject_constants = {
	RATE: old.RATE, HOP: old.HOP, BLOCK: old.BLOCK, ROWS: old.ROWS,
	FMIN: old.FMIN, FMAX: old.FMAX, LOG_SPAN: old.LOG_SPAN,
	RADAR_BANDS: old.RADAR_BANDS, RADAR_FLOOR: old.RADAR_FLOOR,
	NECK_SUB: old.NECK_SUB, ORATE: old.ORATE, OLEN: old.OLEN,
	BPM_MIN: old.BPM_MIN, BPM_MAX: old.BPM_MAX, NB: old.NB,
	XF_BANDS: old.XF_BANDS,
};
export const subject_tables = {
	NOTES: old.NOTES,
	BAL: old.BAL,
	WIDTH_BANDS: old.WIDTH_BANDS,
	PRIOR: old.PRIOR,
};
