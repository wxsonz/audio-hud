# CONTRACT: server/update/

## Job
Tell the pages when a newer release exists: while a page is connected, at most once a day, ask GitHub for the latest release and publish `update` when it is newer than this build. The page can switch it off with `POST /update`.

## Owns
- `update.ts` (the rules, the route, the check), `update_io.ts` (package.json, `<data>/update.json`, the one GitHub request)

## Publishes (others may use this, and only this)
- `update_start(deps) -> t_update`: `deps = { enabled, current, store, fetch_tag, now_ms, publish }`; `t_update.route()` is `POST /update`, `t_update.check()` runs one attempt when one is due
- `update_read_version(repo_dir)`, `update_file_store(data_dir)`, `update_fetch_tag()`: the real edges, used by `server/main.ts`
- `update_due`, `update_version`, `update_newer`, `update_tag_of`, `update_setting_of`: pure rules

## Uses
- `server/http`: `http_json`, `t_request`, `t_reply`, `t_route_entry`
- `shared/`: `t_update_info`

## Behaviours (one test each, tests/server/update/)
- **B1** When no check was tried or the last one is a day old or more, then `update_due` is true; within the day, false.
- **B2** `update_version` takes `v1.2.0` or `1.2.0` to `1.2.0`; anything else is null.
- **B3** `update_newer` compares x.y.z as numbers (`1.10.0` is newer than `1.9.0`; equal or older is not newer).
- **B4** When a page connects and a check is due, then the release is fetched once, the attempt time is saved, and when the tag is newer `publish` gets `{version, url}` (url is `UPDATE_PAGE`).
- **B5** When a check is not due, then nothing is fetched.
- **B6** When the setting is off (env, or the page), then nothing is fetched; the page cannot turn on a check that the env turned off.
- **B7** When the fetch fails or the tag is not x.y.z, then nothing is published, and the attempt is still saved (no retry at each connect).
- **B8** When the release is the same as or older than this build, then nothing is published.
- **B9** `POST /update` with `{check: false}` answers 200 `{ok:true}` and stops the checks; `{check: true}` turns them on again (not when the env turned them off) and checks when one is due; a body that is not `{check: boolean}` is 400.
- **B10** `update_file_store` keeps the attempt time in `<data>/update.json` across restarts; a missing or broken file reads as no attempt.

## Rules here
- Never asks GitHub while the setting is off, and never more than once a day. The request sends only a User-Agent of `audio-hud`, the accept header and the timeout (5 s); no identifying data.

## Done when
- `npm run check:folder server/update` passes.
