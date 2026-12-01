// The row mapping the fft golden reads: dsp/fft/index.ts, under the old names.
// The golden test and its data did not change (PROOF-3).
export {
	fft_row_edge as rowEdge,
	fft_row_freq as rowFreq,
	fft_row_of_freq as rowOfFreq,
} from "../../dsp/fft/index.ts";
