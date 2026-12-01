// The constants and tables the shared golden reads: shared/index.ts.
// (Until shared/ existed this file pointed at the old dsp.ts; the golden did
// not change, which is the proof that shared/ holds the same numbers.)
import * as shared from "../../shared/index.ts";

export const subject_constants = {
	RATE: shared.RATE, HOP: shared.HOP, BLOCK: shared.BLOCK, ROWS: shared.ROWS,
	FMIN: shared.FMIN, FMAX: shared.FMAX, LOG_SPAN: shared.LOG_SPAN,
	RADAR_BANDS: shared.RADAR_BANDS, RADAR_FLOOR: shared.RADAR_FLOOR,
	NECK_SUB: shared.NECK_SUB, ORATE: shared.ORATE, OLEN: shared.OLEN,
	BPM_MIN: shared.BPM_MIN, BPM_MAX: shared.BPM_MAX, NB: shared.NB,
	XF_BANDS: shared.XF_BANDS,
};
export const subject_tables = {
	NOTES: shared.NOTES,
	BAL: shared.BAL,
	WIDTH_BANDS: shared.WIDTH_BANDS,
	PRIOR: shared.PRIOR,
};
