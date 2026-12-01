# Card 21: server/tracklog

model: sonnet
wave: 2
depends on cards: none

## You may edit only
- `server/tracklog/**`
- `tests/server/tracklog/**`
- `tests/golden/server_legacy_disk.test.ts` and `tests/golden/data/server_legacy_disk.json` (delete them)
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `server/tracklog/CONTRACT.md` (the job and the behaviours B1..) and `server/tracklog/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Keep the play log: one file per finished play is the truth, a SQLite index over them answers `/track` and `/library`.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `server.ts` lines 43-50 sqlite open and `CREATE TABLE`; 54-55 `LIB_FIELDS` (now `shared/track_log.ts` `LIBRARY_FIELDS`); 502-522 `/log` and `/track`; 538-551 `/library`

## Judgement notes
- File name: `<played_at>-<trackid>.json` with every character outside `[A-Za-z0-9._-]` in the trackid replaced by `_` (Spotify ids look like `/com/spotify/track/abc`). Two plays with the same name: keep both by appending `-2`, `-3`.
- The index table: `plays(file TEXT PRIMARY KEY, trackid TEXT, played_at INTEGER)` plus the `summary` JSON text for `/library` (so it never re-reads files per request). Ordering key for 'latest' is `(played_at, file)`.
- Legacy import happens once: only when `plays/` is empty and `tracks.db` exists. Rows keep `played_at`, `summary`, `lane` (a null lane becomes `lane: null`).
- Document the two file formats in the contract with an example each (FLOW-7).

## Publish
Fill the bodies of the stubs in `server/tracklog/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `tracklog_open(data_dir) -> t_tracklog`: creates `plays/`, imports a legacy `tracks.db` once, opens or rebuilds the index
- `t_tracklog.append(record) -> boolean`: write the play file atomically, add it to the index
- `t_tracklog.track(id) -> t_track_reply`, `t_tracklog.library() -> t_library_reply`
- `t_tracklog.reindex() -> number`: drop the index and rebuild it from the files; returns the count
- `tracklog_routes(log) -> t_route_entry[]`: `POST /log`, `GET /track`, `GET /library`
- `tracklog_file_name(record) -> string`: `<played_at>-<safe trackid>.json`

## Proof
- `tests/golden/data/server_play_log.json`: the HTTP answers must not change. `tests/golden/server_legacy_disk.test.ts` and `data/server_legacy_disk.json` pin the OLD disk layout and are REPLACED by your file-format tests: delete both, say so in the commit.
- Write the tests of `tests/server/tracklog/*.test.ts`: one per behaviour B1..B8, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/server/tracklog/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder server/tracklog     # typecheck, arch, tests, size, style for your folder
node --test "tests/server/tracklog/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `server/tracklog: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder server/tracklog` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
