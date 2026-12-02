# CONTRACT: server/mpris/

## Job
Read what the player is doing over MPRIS and publish it as `now`.

## Owns
- `mpris.ts`, the debounce timer and the last published state

## Publishes (others may use this, and only this)
- `mpris_start(deps) -> t_mpris`: `deps = { exec, publish, player_name, has_clients, now_ms? }` (`now_ms` defaults to the real clock); watches `PropertiesChanged`/`Seeked` on D-Bus, refreshes (debounced 50 ms), re-reads every 5 s while a client is connected; the poll is armed by `refresh()` and stops once no client is left
- `t_mpris.refresh()`: read and publish now (first client, forced)
- `mpris_read_now(exec, player_name, now) -> Promise<t_now>`: one `GetAll`, pure parse of the answer; `now()` is read once the answer is in
- `mpris_now_key(n) -> string`: the change key (`at` zeroed, position ignored while Playing)

## Uses
- `server/exec`: `t_exec exec_watch`
- `shared/`: `t_now`

## Behaviours (one test each, tests/server/mpris/)
- **B1** When the player does not answer, then `now` is `{"status":"Stopped","at":<ms>}`.
- **B2** When `GetAll` answers (the fixture of `server_fixtures.ts`), then `now` equals `server_events_initial.json` key `now` (`at` ignored).
- **B3** When `artist` is an array, then it is joined with ", "; lengths and positions are microseconds / 1e6 seconds.
- **B4** Every read (watch line, watch exit, poll, connect) is a forced refresh and publishes, as the old server did: a seek while playing only moves the position, and a change-key rule would drop it. The change key (`at` zeroed, position ignored while playing) is kept only to compare states.
- **B5** When a `PropertiesChanged` line arrives, then a refresh runs within 100 ms and publishes the new state (`server_events_now_change.json`).
- **B6** When no client is connected, then no 5 s timer wakes up.
- **B7** When refreshes come while a read is running, then one more read runs after it and publishes, so a change in that window is not lost.

## Rules here
- Reads only; never controls the player.

## Done when
- `npm run check:folder server/mpris` passes.
