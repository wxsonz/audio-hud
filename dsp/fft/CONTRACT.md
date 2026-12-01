# CONTRACT: dsp/fft/

## Job
Turn blocks of stereo samples into power spectra, and map FFT bins onto the log-frequency rows of a spectrogram column.

## Owns
- `fft.ts` (the transform), `fft_rows.ts` (row edges and the bin-to-row maps)

## Publishes (others may use this, and only this)
- `fft_create(n) -> t_fft`: a radix-2 transform of size n (power of 2) with its Hann window
- `fft_analyse(f, ring, end, mask)`: window the last n samples of the two rings `ring.l`, `ring.r` (L real, R imaginary), transform, fill `pL pR pM pS pSum` (sum-calibrated: a full-scale sine reads 0 dB)
- `fft_transform(f)`, `fft_inverse(f, re, im)`: in-place forward / inverse on `f.re`, `f.im` (the caller fills them first: they are the input door)
- `fft_row_map_create(n) -> t_row_map`: for each of `ROWS` rows the weighted bins that feed it at size n
- `fft_row_edge(r)`, `fft_row_freq(r)`, `fft_row_of_freq(f)`: row edge Hz, row centre Hz, fractional row of a frequency
- `fft_rows_in(f0, f1) -> number[]`: the rows whose centre is in [f0, f1)

## Uses
- `shared/`: `RATE ROWS FMIN LOG_SPAN`

## Behaviours (one test each, tests/dsp/fft/)
- **B1** When the input is a full-scale sine on a bin centre, then `pSum` summed over the main lobe is 1 (0 dB).
- **B2** When rows are built for a size, then `row_map.start/len` cover every row and a row narrower than a bin interpolates two bins.
- **B3** When `fft_row_freq` is called for row r, then it equals the old `rowFreq(r)` for all 256 rows (`tests/golden/fft.test.ts`).
- **B4** When a forward transform is followed by `fft_inverse`, then the input comes back within 1e-9.
- **B5** When `fft_rows_in(250, 4000)` is asked, then it returns the same rows the old `rowsIn` did.

## Rules here
- Pure: no clock, no I/O. Scratch buffers are fields of `t_fft` that its own functions fill; no module-level state.

## Done when
- `npm run check:folder dsp/fft` passes; `tests/golden/fft.test.ts` and, once dsp/engine is built, the engine goldens.
