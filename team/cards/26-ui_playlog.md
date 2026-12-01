# Card 26: ui/playlog

model: sonnet
wave: 2
depends on cards: none

## You may edit only
- `ui/playlog/**`
- `tests/ui/playlog/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/playlog/CONTRACT.md` (the job and the behaviours B1..) and `ui/playlog/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Keep the per-track scope of the page: means while a track plays, the finished-track log post, the library and the last play.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 190-194 `trackInfo library acc listened playedAt`; 326-365 `fetchTrack fetchLibrary accAdd accMean summary laneJson logTrack` (`laneJson` stays in `ui/lane`: it comes in as `deps.lane_json`); 372-380 the accumulation half of `onStats`; 846-852 `pct`; 774-775 and 2043-2050 `libBalCache libBal refreshLibBal`

## Publish
Fill the bodies of the stubs in `ui/playlog/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `playlog_create(deps) -> t_playlog`: `t_playlog` = `t_library_view` plus the requests below; `deps = { fetch_json, post_json, now_ms, on_ghost, lane_json, on_library }`
- `t_playlog.on_stats(s, is_playing)`: add 0.1 s to `listened` while playing and sound > -70 dB; accumulate the means while heard and level > -60 dB
- `t_playlog.on_track_change(previous, next, last_stats, ctx)`: log `previous` if it has `listened >= 30` and heard; start a new scope; fetch `/track`
- `t_playlog.reset_means()`: forget the means (the `r` key); `t_playlog.refresh_library() -> Promise<void>`
- `playlog_summary(input) -> t_track_summary`: pure; `input` = `{ now, stats, means, listened_s, played_at, ctx }`

## Proof
- none; the summary keys must equal `LIBRARY_FIELDS` + the log fields of `shared/track_log.ts`.
- Write the tests of `tests/ui/playlog/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/playlog/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/playlog     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/playlog/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/playlog: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/playlog` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
