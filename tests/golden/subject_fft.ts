// The row mapping the fft golden reads. When dsp/fft is built, only this file
// changes (point it at dsp/fft/index.ts); the golden must not.
export { rowEdge, rowFreq, rowOfFreq } from "../../dsp.ts";
