// dsp/fft: FFT power spectra and the log-frequency row maps of the
// spectrogram.
// Moved from dsp.ts (FFT, RowMap, rowEdge/rowFreq/rowOfFreq, rowsIn).
// Contract: CONTRACT.md.
import type { t_fft, t_ring, t_row_map } from "./fft_types.ts";

export function fft_create(n: number): t_fft
{
	throw new Error("not built yet");
}

export function fft_analyse(
	f: t_fft, ring: t_ring, end: number, mask: number): void
{
	throw new Error("not built yet");
}

export function fft_transform(f: t_fft): void
{
	throw new Error("not built yet");
}

export function fft_inverse(
	f: t_fft, re: Float64Array, im: Float64Array): void
{
	throw new Error("not built yet");
}

export function fft_row_map_create(n: number): t_row_map
{
	throw new Error("not built yet");
}

export function fft_row_edge(r: number): number
{
	throw new Error("not built yet");
}

export function fft_row_freq(r: number): number
{
	throw new Error("not built yet");
}

export function fft_row_of_freq(f: number): number
{
	throw new Error("not built yet");
}

export function fft_rows_in(f0: number, f1: number): number[]
{
	throw new Error("not built yet");
}
export type { t_fft, t_ring, t_row_map } from "./fft_types.ts";
