# Card 41: ui/schedule

model: sonnet
wave: 2
depends on cards: none

## You may edit only
- `ui/schedule/**`
- `tests/ui/schedule/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/schedule/CONTRACT.md` (the job and the behaviours B1..) and `ui/schedule/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Decide when each canvas redraws: only when something it shows changed, at its speed cap, and never while nothing changes.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 6-18 `FAST_FPS SLOW_FPS HIDDEN_MS IDLE_MS`; 226-233 `dirty mark CANVASES markAll` and the capture listeners; 1986-2041 `lastRender ... onScreen looping setOnScreen idle frame`
- Changes on purpose (decision 007): the 4 fps idle frame and the 1 s full redraw are gone; `idle()` is not needed because a quiet page draws nothing; the lane is a drawer with a clock, not a 100 ms timer.

## Judgement notes
- What 'changes' means per canvas (write it in the contract's Fields section too): spectrogram: new columns or a palette/gain/tilt/resize/theme change; radar: new radar arrays, then about 1 s more while the trail fades; loud: a new lane point or stats; rhythm: new onset values or tempo, and while playing with a locked tempo (beat clock); neck: new stats or tempo, and while playing with a bar clock; tone, bal, stereo: stats/long-term data or a glide still moving; harm, scale, track: stats; func: stats, and while playing with chords (the live chord grows); chain: an `ee` message or a `chain` event; lane: a lane point, a `now` event, and while playing (the playhead).
- Every canvas: any pointer, key, wheel or context-menu event, a layout or theme change, a resize, becoming visible again.

## Publish
Fill the bodies of the stubs in `ui/schedule/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `schedule_create(deps) -> t_schedule`: `deps = { drawers, shown, clocks, glide, spec_pending, request_frame, cancel_frame, now_ms, visible, on_frame }`
- `t_schedule.mark(ids)`, `mark_all()`: say a canvas changed; requests a frame if none is pending and drawing is allowed
- `t_schedule.set_on_screen(on)`: KWin's `vis`; false stops everything, true marks all and starts
- `t_schedule.note_visible()`: the window became visible or got the pointer/focus (marks all, starts)
- `t_schedule.pending() -> boolean`: a frame is requested (tests)

## Proof
- none. Test with fake `request_frame` (a queue you pump), fake clocks and drawers that count draws. Include the PLAN.md rule 3 cases as tests.
- Write the tests of `tests/ui/schedule/*.test.ts`: one per behaviour B1..B8, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/schedule/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/schedule     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/schedule/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/schedule: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/schedule` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
