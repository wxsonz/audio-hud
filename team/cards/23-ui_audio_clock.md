# Card 23: ui/audio_clock

model: sonnet
wave: 2
depends on cards: 10 (dsp/engine), 11 (dsp/transfer) (their folders must be built and green before you start; if one is not, stop and say so)

## You may edit only
- `ui/audio_clock/**`
- `tests/ui/audio_clock/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/audio_clock/CONTRACT.md` (the job and the behaviours B1..) and `ui/audio_clock/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Run the engine on the audio clock inside a Web Worker: pump the PCM streams in, post results out, and stay silent when nothing differs.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `worker.ts` (all): lines 1-17 state; 19-41 `pump`; 43-70 `onTrack onHeard start heard`; 72-79 `self.onmessage`; 81-108 the three `setInterval`s -> `deps.every` with an idle rule

## Judgement notes
- The page sends `{t:'start', q}` only (the old `tap` form is dropped; `ui/nowplaying` builds `q`).
- Idle rule, exactly: once `engine_is_silent` and the last `stats`, `radar`, `tempo` posted equal the current ones, cancel the three timers; re-arm them from the PCM handler when the engine is not silent or a message from the page needs an answer. Keep reading the stream: 'zero' here is no posts and no timers; the stream itself costs ~0.4 % of a core (decision 007).

## Publish
Fill the bodies of the stubs in `ui/audio_clock/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `clock_create(deps) -> t_clock`: `deps = { post, fetch_pcm, now_ms, sleep_ms, every }`; `t_clock.handle(msg: t_to_worker)`
- `worker_entry.ts` (not imported by anyone): `self.onmessage` calls `clock.handle`; the page starts it with `new Worker("/ui/audio_clock/worker_entry.ts", { type: "module" })`

## Proof
- No golden of its own. Test with a fake `fetch_pcm` that serves `tests/golden/signals.ts` signals in 4096-byte pieces and a manual `every`; compare the posted `cols` digests with `tests/golden/data/engine_*.json` where the schedule matches, and write explicit tests for the idle rule.
- Write the tests of `tests/ui/audio_clock/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/audio_clock/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/audio_clock     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/audio_clock/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/audio_clock: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/audio_clock` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
