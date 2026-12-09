# CONTRACT: server/mpris/

## Job
Read what the player is doing over MPRIS and publish it as `now`. The player is
chosen from the names on the bus: Spotify when it is listed, else the one that
is Playing, else the one chosen before while it is still listed, else the first
`org.mpris.MediaPlayer2.*` name.

## Owns
- `mpris.ts`, the debounce timer, the chosen player and the last published state

## Publishes (others may use this, and only this)
- `mpris_start(deps) -> t_mpris`: `deps = { exec, publish, player_name, has_clients, now_ms? }` (`player_name` is Spotify's bus name: preferred when listed, and the fallback when ListNames fails or lists no player; `now_ms` defaults to the real clock); watches `PropertiesChanged`/`Seeked` on the chosen player (the watch restarts when the choice changes), refreshes (debounced 50 ms), re-reads every 5 s and re-picks the player every 3 s while a client is connected; both timers are armed by `refresh()` and stop once no client is left
- `t_mpris.refresh()`: choose the player again, then read and publish now (first client, forced)
- `mpris_read_now(exec, player_name, now) -> Promise<t_now>`: one `GetAll`, pure parse of the answer; `now()` is read once the answer is in; `now.player` is the bus name's short form (`spotify`, `firefox`, ...)
- `mpris_now_key(n) -> string`: the change key (`at` zeroed, position ignored while Playing)

## Uses
- `server/exec`: `t_exec exec_watch`; `busctl ListNames` and `GetAll`, `gdbus monitor`
- `shared/`: `t_now`

## Behaviours (one test each, tests/server/mpris/)
- **B1** When the player does not answer, then `now` is `{"status":"Stopped","at":<ms>}`.
- **B2** When `GetAll` answers (the fixture of `server_fixtures.ts`), then `now` equals `server_events_initial.json` key `now` (`at` ignored).
- **B3** When `artist` is an array, then it is joined with ", "; lengths and positions are microseconds / 1e6 seconds.
- **B4** Every read (watch line, watch exit, poll, connect) is a forced refresh and publishes, as the old server did: a seek while playing only moves the position, and a change-key rule would drop it. The change key (`at` zeroed, position ignored while playing) is kept only to compare states.
- **B5** When a `PropertiesChanged` line arrives, then a refresh runs within 100 ms and publishes the new state (`server_events_now_change.json`).
- **B6** When no client is connected, then no 5 s timer wakes up.
- **B7** When refreshes come while a read is running, then one more read runs after it and publishes, so a change in that window is not lost.
- **B8** When Spotify and another player are listed, then Spotify is chosen, even while the other one is Playing.
- **B9** When Spotify is not listed, then the Playing player is chosen, else the first name listed; `now.player` names it and the watch follows it.
- **B10** When the Playing player changes, then the choice follows within the 3 s re-pick while a client listens, and the watch moves to it.
- **B11** When ListNames fails (or lists no player), then the Spotify name is read and watched, as before the choice existed.

## Rules here
- Reads only; never controls the player.

## Done when
- `npm run check:folder server/mpris` passes.
