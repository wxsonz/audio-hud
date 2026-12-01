// Types of dsp/fft.
export type t_fft =
{
	n: number;
	half: number;
	/* bit-reversed index of each sample */
	rev: Uint32Array;
	/* twiddle factors, half of them */
	cos_t: Float64Array;
	sin_t: Float64Array;
	win: Float64Array;
	re: Float64Array;
	im: Float64Array;
	pL: Float64Array;
	pR: Float64Array;
	pM: Float64Array;
	pS: Float64Array;
	pSum: Float64Array;
};

/* the two channels of a ring buffer of samples */
export type t_ring = { l: Float32Array; r: Float32Array };

/* for row r: bins idx[start[r] .. start[r] + len[r]) with weights wt */
export type t_row_map =
{
	start: Int32Array;
	len: Int32Array;
	idx: Int32Array;
	wt: Float64Array;
};
