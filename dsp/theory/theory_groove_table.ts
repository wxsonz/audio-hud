// The tuned numbers and the template rows of theory_name_groove (FLOW-4,
// decision 006): one table of thresholds, and the grooves and shapes it
// matches. Ported from the necklace lab's name.ts (NAME_TUNE).

/* Thresholds. Scores are cosines of zero-mean unit vectors, 0..1. */
export const GROOVE_TUNE =
{
	/* weight of each neighbour in the circular +-1 step smoothing (swing,
	 * bin spill) */
	blur: 0.08,
	/* raw band maximum below this is silence */
	min_peak: 1e-6,
	/* band sd / max below this is flat noise */
	min_sd_ratio: 0.08,
	/* band (max - mean) / max below this is flat noise */
	min_contrast: 0.15,
	/* joint (kick + upper) score a groove needs */
	joint_min: 0.64,
	/* default kick and upper floors of a joint row (a row can override) */
	joint_kick_min: 0.50,
	joint_up_min: 0.52,
	/* stricter floor of the single-layer fallback (kit, shape, Euclid) */
	single_min: 0.74,
	/* floor of a layer's own name at the chosen rotation */
	layer_min: 0.62,
	/* floor of a continuous Euclidean E(k,n) */
	euclid_min: 0.78,
	/* the high band counts this much against mid for snare templates */
	hi_weight: 0.90,
	/* score bonus to keep the previous groove, and its rotation as well */
	hyst_groove: 0.03,
	hyst_rot: 0.04,
	/* how far below joint_min / single_min a locked groove may sink */
	hyst_drop: 0.05,
} as const;

/* a groove: the kick steps and the steps of the snare layer (mid or high) */
export type t_joint_row =
{
	name: string;
	kick: number[];
	upper: number[];
	kick_min?: number;
	up_min?: number;
	/* only mid counts, so off-beat house hats do not collide with it */
	mid_only?: boolean;
};

/* step 0 = beat 1; a 16-step bar has 4 steps per beat */
export const JOINT_ROWS_16: t_joint_row[] = [
	{ name: "dembow (reggaeton)", kick: [0, 4, 8, 12], upper: [3, 6, 11, 14] },
	{
		name: "four on the floor + backbeat",
		kick: [0, 4, 8, 12],
		upper: [4, 12],
	},
	{ name: "breakbeat", kick: [0, 10], upper: [4, 12] },
	{ name: "rock / pop beat", kick: [0, 8], upper: [4, 12] },
	/* a 0.5x tempo lock: two rock bars in 16 steps */
	{
		name: "rock / pop beat",
		kick: [0, 4, 8, 12],
		upper: [2, 6, 10, 14],
		kick_min: 0.58,
		up_min: 0.62,
		mid_only: true,
	},
	/* half-time, or a 2x tempo lock of a slow rock / hip-hop groove */
	{ name: "half-time", kick: [0, 6], upper: [8], up_min: 0.64 },
	{ name: "half-time", kick: [0, 10], upper: [8], up_min: 0.64 },
	{
		name: "half-time",
		kick: [0],
		upper: [8],
		kick_min: 0.45,
		up_min: 0.65,
	},
];

/* 3/4 and 6/8 on 12 steps */
export const JOINT_ROWS_12: t_joint_row[] = [
	{ name: "waltz (3/4)", kick: [0], upper: [4, 8] },
	{ name: "compound (6/8)", kick: [0, 6], upper: [3, 9] },
];

/* what the kick layer alone can be called (16 steps, fixed rotation) */
export const KICK_ROWS_16: [string, number[]][] = [
	["four on the floor", [0, 4, 8, 12]],
	["rock kick (1 & 3)", [0, 8]],
	["breakbeat kick", [0, 10]],
];

/* what the mid or high layer alone can be called (fixed rotation) */
export const UPPER_ROWS_16: [string, number[]][] = [
	["backbeat", [4, 12]],
	["dembow", [3, 6, 11, 14]],
];

/* rotation-free shapes on a 16-step bar */
export const SHAPE_ROWS_16: [string, number[]][] = [
	["double tresillo", [0, 3, 6, 8, 11, 14]],
	["tresillo (3+3+2)", [0, 6, 12]],
	["habanera", [0, 3, 4, 6, 8, 11, 12, 14]],
	["son clave", [0, 3, 6, 10, 12]],
	["rumba clave", [0, 3, 7, 10, 12]],
	["bossa nova", [0, 3, 6, 10, 13]],
];
