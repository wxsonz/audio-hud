# Card 03: server/config

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `server/config/**`
- `tests/server/config/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/config/CONTRACT.md` (the job and the behaviours B1..) and `server/config/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Turn the process environment into the server's paths and settings, once, so no other folder reads `process.env`.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` line 12 `PORT`; 14 `WIN`; 16 `PLAYER`; 44 `dataDir`; 53 `CONF_DIR`; 165 `HUDCAP`; 209-210 `EE_DB`, `EE_PRESETS`; 409 `process.env.XDG_CACHE_HOME || ~/.cache` (the cache dir)

## Publish
Fill the bodies of the stubs in `server/config/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `config_read(env, platform, home, repo_dir) -> t_config`: pure; `env` is `process.env`, `platform` is `process.platform`
- type `t_config`: `{ port, is_windows, repo_dir, data_dir, conf_dir, cache_dir, ee_db, ee_presets, hudcap_path, player_name }`

## Proof
- No golden of its own: the black-box `tests/golden/server.test.ts` covers it through `server/main.ts` in the integration card. Test against the old defaults above.
- Write the tests of `tests/server/config/*.test.ts`: one per behaviour B1..B5, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/config/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/config     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/config/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/config: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/config` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
