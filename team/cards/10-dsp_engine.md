# Card 10: dsp/engine

model: sonnet
wave: 2
depends on cards: 01 (dsp/fft), 02 (dsp/theory) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `dsp/engine/**`
- `tests/dsp/engine/**`
- `tests/golden/subject_engine.ts`
- `tests/support/signals.ts` (create it from `test/signals.ts`)
- `tests/dsp/engine/` (the four moved test files)
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `dsp/engine/CONTRACT.md` (the job and the behaviours B1..) and `dsp/engine/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Analyse stereo PCM on the audio clock and publish per-hop columns, per-block lane points and per-track stats.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `dsp.ts` lines 162-189 per-sample constants (`KB1 KA1 KA2 TP_H`), tempo/key constants (`VOTE_DECAY SWITCH_* KS_*`; `COMMON`/`PRIOR` are already in `shared/tables.ts`) -> the engine file that uses them
- `dsp.ts` lines 211-213 `TIER_N RING DR_BLOCK`; 215-275 the fields -> `engine_state.ts`
- `dsp.ts` 277-321 constructor, `setGainDb`, `reset`; 323-365 `push`; 367-441 `block drBlock integrated loudnessRange dynamicRange` -> `engine_loudness.ts` (+ create/reset/set_gain in `engine_state.ts`)
- `dsp.ts` 445-541 `hop silentHop tierRows radar`; 627-666 `features` -> `engine_spectrum.ts`
- `dsp.ts` 543-625 `onsetFrame neckAdd neckFold neckView`; 775-917 `odfWindow tempoScores updateTempo updateBeat rhythmExtras` -> `engine_rhythm.ts`
- `dsp.ts` 667-774 `retune pitch tune chordStep slow theory`; 919-941 `bestKey` -> `engine_harmony.ts`
- `dsp.ts` 943-1051 `takeCols takeOdf takeLanes tempoView snapshot theoryView`; 1059-1065 `kw` -> `engine_view.ts` / `engine_loudness.ts`

## Judgement notes
- Order of work: (1) `engine_state.ts` with the type and `engine_create`; (2) one file at a time, running the engine goldens after each; (3) only then add `engine_is_silent` and `first_hop`.
- Method calls between sections (`this.slow()` inside `onsetFrame` and `silentHop`, `this.hop()` inside `push`) become calls between the files. Avoid import cycles: pass the function you need as a parameter or move the call up into `engine_view.ts`/`engine_state.ts`, whichever keeps the output identical.
- Run `npm run golden:engine` after every step; a changed byte means the step is wrong, not the golden (PROOF-6).
- Move the four old test files `test/loudness.test.ts`, `test/music.test.ts`, `test/spectrum.test.ts`, `test/theory.test.ts` into `tests/dsp/engine/` (`test/signals.ts` becomes `tests/support/signals.ts`; check first with `ls tests/support` that no other card created it). The old `test/` folder is deleted by the integration card, not by you.
- `engine_take_cols` must report `first_hop`: count hops in the state (`hops` already exists) and remember the hop of the oldest column kept.

## Publish
Fill the bodies of the stubs in `dsp/engine/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `engine_create({ spectral? }) -> t_engine`; `engine_push(e, pcm)`; `engine_set_gain_db(e, db)`; `engine_reset(e)` (new track scope)
- `engine_snapshot(e) -> t_stats`; `engine_tempo_view(e) -> t_tempo_view`
- `engine_take_cols(e) -> t_cols | null` (now with `first_hop`); `engine_take_odf(e)`; `engine_take_lanes(e)`
- `engine_radar(e) -> t_radar` (copies); `engine_long_term_db(e) -> Float32Array` (what the worker posts as `lt`)
- `engine_hops(e)`, `engine_loudness_range(e)`, `engine_is_silent(e)` (true after 1 s of digital silence: the gate in the old `hop`)
- type `t_engine` (opaque to callers)

## Proof
- `tests/golden/engine.test.ts` -> `tests/golden/subject_engine.ts` imports `dsp/engine/index.ts`; the adapter must return the OLD shapes: `subject_engine_take_cols` drops `first_hop`. Do not touch `engine.test.ts`, `engine_run.ts` or any `data/engine_*.json`.
- Write the tests of `tests/dsp/engine/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/dsp/engine/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder dsp/engine     # typecheck, arch, tests, size, style for your folder
node --test "tests/dsp/engine/**/*.test.ts"
npm run golden                      # all goldens: the ones you own pass on the new code, the rest still pass on the old
```
Commit when `check:folder` is green: one commit, message `dsp/engine: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder dsp/engine` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
