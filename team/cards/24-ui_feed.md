# Card 24: ui/feed

model: sonnet
wave: 2
depends on cards: none

## You may edit only
- `ui/feed/**`
- `tests/ui/feed/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/feed/CONTRACT.md` (the job and the behaviours B1..) and `ui/feed/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Hold the latest analysis data from the worker and the eased copies the tiles draw, and say which canvases each message makes dirty.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `hud.ts` lines 164-170 `S XS tempo beatWall barWall barMs ee`; 174-182 radar and odf rings (`rX rY rLev odf LT odfN`; the spectrogram history `hDb hDx hDy hHead pending` goes to `ui/spectrogram`); 183-185 loudness history `histM histS histP hCount`; 196-224 display copies and `glide gl glideViews`; 236-252 `worker.onmessage` (the `status` branch writes `st`); 367-395 `onStats` (its play-log accumulation goes to `ui/playlog` via `on_stats`; the text refresh to `ui/main`) and `onLanes` (the hist writes; the lane writes go through `on_lane`)
- Mapping of old globals to the view: `S` to `stats()`, `XS` to `dsp_load()`, `tempo` to `tempo()`, `LT` to `long_term_db()`, `LTd` to `long_term_display()`, `balD` `balance_display()`, `toneD` `tone_display()`, `rX rY rLev` `radar()`, `rXd rYd rLevd` `radar_display()`.

## Publish
Fill the bodies of the stubs in `ui/feed/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `feed_create(deps) -> t_feed`: `deps = { now_ms, mark, on_cols, on_lane, on_stats }`; `t_feed` = `t_feed_view` plus the requests below
- `t_feed.on_message(msg: t_from_worker)`: store it, forward `cols` and `lane` through the callbacks, mark the canvases of `feed_marks`
- `t_feed.glide_step(dt_s) -> { tone, bal, stereo }`: move every display copy toward its target; each flag says that group is still moving
- `t_feed.set_offset_ms(ms)`: the visual beat offset (from `ui/view`), applied to `beat_wall_ms` and `bar_wall_ms`
- `t_feed.clear_ee()`: forget the Easy Effects curve (nerd mode off)

## Proof
- none. Feed it messages built from `tests/golden/data/engine_drums_128_bpm.json` values if you need realistic stats.
- Write the tests of `tests/ui/feed/*.test.ts`: one per behaviour B1..B7, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/feed/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/feed     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/feed/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/feed: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/feed` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
