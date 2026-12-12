// Sizes and rates every part of audio-hud agrees on (FLOW-9 rows in FIELDS.md).
// Pinned by tests/golden/shared.test.ts.

/* sample rate of the capture, Hz */
export const RATE = 48000;
/* frames per analysis hop (one spectrogram column) */
export const HOP = 512;
/* frames per loudness block: 100 ms */
export const BLOCK = RATE / 10;
/* log-frequency rows of a spectrogram column, row 0 = 20 Hz */
export const ROWS = 256;
export const FMIN = 20;
export const FMAX = 20000;
export const LOG_SPAN = Math.log(FMAX / FMIN);
export const RADAR_BANDS = 72;
/* dB: a radar band below this is silent */
export const RADAR_FLOOR = -66;
/* with its left-right map the radar module is this much longer than its
 * square: ui/layout sizes the box, ui/radar cuts it */
export const RADAR_MAP_SHARE = 0.5;
/* necklace bins per step */
export const NECK_SUB = 4;
/* onset function rate: 93.75 Hz */
export const ORATE = RATE / HOP;
/* 8 s of onset function, in values */
export const OLEN = ORATE * 8;
export const BPM_MIN = 60;
export const BPM_MAX = 260;
/* number of whole BPM values the tempo vote covers */
export const NB = BPM_MAX - BPM_MIN + 1;
/* bands of the Easy Effects transfer curve */
export const XF_BANDS = 64;
