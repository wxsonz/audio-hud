# CONTRACT: server/tracklog/

## Job
Keep the play log: one file per finished play is the truth, a SQLite index over them answers `/track` and `/library`.

## Owns
- `<data_dir>/plays/*.json` (the truth), `<data_dir>/index.sqlite` (derived), `tracklog.ts`, `tracklog_files.ts`, `tracklog_index.ts`

## Publishes (others may use this, and only this)
- `tracklog_open(data_dir, now?, warn?) -> t_tracklog`: creates `plays/`, imports a legacy `tracks.db` once, opens or rebuilds the index; `now` (default `Date.now`) stamps a play whose summary has no `played_at`, `warn` hears how many play files were unreadable
- `t_tracklog.append(record) -> boolean`: write the play file atomically, add it to the index
- `t_tracklog.track(id) -> t_track_reply`, `t_tracklog.library(tap?) -> t_library_reply`
- `t_tracklog.reindex() -> number`: drop the index and rebuild it from the files; returns the count
- `tracklog_routes(log) -> t_route_entry[]`: `POST /log`, `GET /track`, `GET /library`
- `tracklog_file_name(record) -> string`: `<played_at>-<safe trackid>.json`

## Uses
- `server/http`: `t_route_entry http_json http_read_body`
- `shared/`: `t_play_record t_track_reply t_library_reply LIBRARY_FIELDS`

## Behaviours (one test each, tests/server/tracklog/)
- **B1** When `append` gets a record whose summary has a string `trackid`, then a file `plays/<played_at>-<trackid>.json` exists with the record, written to a temp name in `plays/` then renamed (TS-9).
- **B2** When the summary lacks `trackid`, is not an object, or the body is not JSON, then `POST /log` answers 400 `{"ok":false}` and nothing is written.
- **B3** When the same track was played twice, then `/track?id=` reports `plays: 2` and the summary and lane of the one with the highest `played_at` (ties: the later file).
- **B4** When the id is unknown or missing, then `{plays:0,last:null,lane:null}`.
- **B5** `/library` has, per `LIBRARY_FIELDS` name, the sorted finite numbers of the latest play of each track, and `n` = number of tracks (`server_play_log.json` shapes are unchanged).
- **B6** When the index file is deleted or older than the newest play file, then the next open rebuilds it from the files and the answers are the same.
- **B7** When `<data_dir>/tracks.db` exists and `plays/` has no files, then every row is written out as a play file once (`played_at` from the row), and the old database is left untouched.
- **B8** When a play file is not valid JSON, then it is skipped and counted (`reindex` returns the good ones), never a crash.
- **B9** When `/library?tap=<tap>` is asked, then only plays whose `summary.tap` is that tap count (a play without `tap` counts as `track`, the default), the latest of each track among them, and the reply echoes `tap`. Without `tap` the answer is B5's, all plays.

## File formats
`<data_dir>/plays/<played_at>-<safe trackid>.json` is the truth: one play, the body of `POST /log`. Every character of the trackid outside `[A-Za-z0-9._-]` becomes `_`; a second play with the same name gets `-2`, `-3` before `.json`. A play without a `played_at` in its summary is named and indexed with the time of the write. Example `1764000000000-_com_spotify_track_abc.json`:
```json
{"summary":{"trackid":"/com/spotify/track/abc","title":"One","artist":"X","played_at":1764000000000,"I":-14.2},"lane":{"res":0.5,"m":[-20]}}
```
`lane` is `null` when the play has none. A file that is not JSON, or has no summary with a string `trackid`, is skipped.

`<data_dir>/index.sqlite` is derived and may be deleted at any time. One table, `plays(file TEXT PRIMARY KEY, trackid TEXT, played_at INTEGER, summary TEXT, lane TEXT)`; `summary` and `lane` are the JSON text of the file, so `/track` and `/library` never read files. "Latest" of a track is the highest `(played_at, file)`, a longer name (`-2`) after a shorter one. Example row: `('1764000000000-_com_spotify_track_abc.json', '/com/spotify/track/abc', 1764000000000, '{"trackid":...}', '{"res":0.5,"m":[-20]}')`.

Legacy `<data_dir>/tracks.db` (decision 005, read only, never written or deleted): table `tracks(id INTEGER PRIMARY KEY, trackid, title, artist, played_at INTEGER, summary TEXT, lane TEXT)`. Example row: `(1, 'a', 'One', 'X', 10, '{"trackid":"a","title":"One"}', NULL)` becomes `plays/10-a.json` holding `{"summary":{"trackid":"a","title":"One"},"lane":null}`. Rows are written oldest `id` first.

## Rules here
- FLOW-8: the index can be deleted at any time. FLOW-1: only this folder writes `plays/` and the index. `node:sqlite` is used here only.

## Done when
- `npm run check:folder server/tracklog` passes.
