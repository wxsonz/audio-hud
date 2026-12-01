# CONTRACT: dsp/transfer/

## Job
Estimate the Easy Effects transfer curve (gain and coherence per band, and delay) from the stream before and the stream after it.

## Owns
- `transfer.ts`

## Publishes (others may use this, and only this)
- `transfer_create() -> t_transfer`
- `transfer_push_a(x, pcm)`, `transfer_push_b(x, pcm)`: interleaved stereo of the pre-EE and post-EE streams
- `transfer_update(x) -> { h, coh, delayMs } | null`: `h` dB and `coh` 0..1 per `XF_BANDS` band; null until a lag is found
- type `t_transfer`

## Uses
- `dsp/fft`: `fft_create fft_transform fft_inverse`
- `shared/`: `RATE FMIN FMAX LOG_SPAN XF_BANDS`
- `lib/`: `lib_db lib_ease`

## Behaviours (one test each, tests/dsp/transfer/)
- **B1** When B is A delayed by 100 samples at -6 dB, then `transfer_update` reads -6 dB, coherence above 0.9 and 2.08 ms (the old unit test).
- **B2** When B has not started, then `transfer_update` returns null.
- **B3** When the same inputs are fed in the same pieces, then the answers equal `tests/golden/data/transfer_curve.json`.
- **B4** When the rings wrap (more than 2^17 values), then the answer is unchanged in kind: no throw, finite delay.

## Rules here
- Pure. The lag search runs at most every 5 s of B (`lastGcc`); that cadence is part of the pinned output.

## Done when
- `npm run check:folder dsp/transfer` passes; `tests/golden/transfer.test.ts` passes with `subject_transfer.ts` pointed at the folder.
