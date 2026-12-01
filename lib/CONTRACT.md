# CONTRACT: lib/

## Job
Hold the small helpers that know nothing about audio-hud (SHAPE-1: generic code goes in `lib/`).

## Owns
- `index.ts`: the helpers below. No project types, no imports from other folders.

## Publishes
- `lib_clamp(v, lo, hi) -> number`: v limited to lo..hi
- `lib_mean(a) -> number`: mean, 0 when empty
- `lib_ease(dt_s, tau_s) -> number`: `1 - exp(-dt / tau)`, the step toward a target
- `lib_db(a)`, `lib_pdb(p)`, `lib_lufs(energy) -> number`: amplitude, power and BS.1770 energy to dB
- `lib_is_finite(v) -> boolean`: a number that is not NaN or infinite (type guard)
- `lib_store_create(prefix, storage) -> t_store`: `get(key)`, `set(key, value)`, never throws

## Uses
- nothing.

## Behaviours
- **B1** `lib_lufs`, `lib_db`, `lib_pdb`, `lib_clamp` give the same numbers as the old `dsp.ts` helpers (`tests/golden/lib.test.ts`).
- **B2** `lib_clamp(NaN, 0, 1)` is NaN, as before (the old code did the same).
- **B3** When the storage is null or throws, `get` is null and `set` does nothing.
- **B4** `lib_mean([])` is 0.

## Rules here
- Pure. No DOM, no `node:*`, no clock. `lib_store_create` gets its storage from the caller.

## Done when
- `npm run check:folder lib` passes.
