# CONTRACT: server/chain/

## Job
Read the PipeWire audio chain (graph quantum, default sink, xruns, Spotify's stream, apps) and Easy Effects' state, and publish it as `chain`.

## Owns
- `chain.ts` (pactl/pw-top/pw-metadata reading, the poller and its 2 s timer), `chain_ee.ts` (Easy Effects), `chain_json.ts` (checks at the edge: what the programs print is data from outside)
- the 6 s `pw-top` cache and the Easy Effects ask memory: in the poller's state, not at module level

## Publishes (others may use this, and only this)
- `chain_start(deps) -> t_chain_poller`: `deps = { exec, publish, has_clients, ee_db, ee_presets, now }`; starts nothing by itself; publishes `chain` only when the JSON changed
- `t_chain_poller.poll_now() -> Promise<void>`: poll once now (called when the first client connects); the promise resolves when that poll is published or skipped. With a client it arms the 2 s timer; the timer's tick sees no client, stops itself and starts nothing. `now` is the clock (ms): the pw-top cache (6 s) and the Easy Effects ask (30 s) read it
- `chain_default_quantum(exec) -> Promise<number>`: `clock.quantum` of the graph, read once at start (1024 when unknown)
- `chain_list_sinks(exec) -> Promise<t_sink[]>`, `chain_default_sink(exec) -> Promise<string>`
- `chain_parse_settings(text)`, `chain_parse_pw_top(text, sink)`: pure parsers (tested directly)

(`chain_read` is internal: it is not published. `poll_now` changed from `void` to a promise, so a caller that ignores it still compiles.)

## Uses
- `server/exec`: `t_exec`
- `shared/`: `t_chain` and its parts

## Behaviours (one test each, tests/server/chain/)
- **B1** When the fake programs of `tests/golden/server_fixtures.ts` answer, then the published `chain` JSON equals `server_events_initial.json` key `chain_text` byte for byte.
- **B2** When `pw-metadata` says `clock.quantum 256`, then `graph.defaultQuantum` is 256 and `chain_default_quantum` returns 256; when it says nothing, 1024 (PLAN.md rule 1: the quantum is never changed, only read).
- **B3** When `pw-top` shows two iterations, then `sink.xruns` is the ERR of the LAST one for the default sink.
- **B4** When Spotify's sink input exists, then `stream` has its format, volume %, dB (-Infinity becomes null), corked flag, sink and the other apps on the same sink.
- **B5** When `easyeffects_sink` does not exist, then `ee` is `off` and `easyeffects` is NEVER run (it would launch the app).
- **B6** When Easy Effects runs, then `easyeffects -b 3` is asked only when it (re)appears, its rc file changed, or 30 s passed.
- **B7** When no client is connected, then no process is started: no timer fires (idle costs zero). Decision 007.

## Rules here
- The state of `driver_cache`, `ee_*` timers lives in the poller object, not at module level (CODE-5).

## Done when
- `npm run check:folder server/chain` passes.
