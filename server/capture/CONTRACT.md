# CONTRACT: server/capture/

## Job
Serve the raw PCM of a tap: start `pw-record` at the graph's quantum on the right target, and link chosen apps into an app capture.

## Owns
- `capture.ts` (the `/pcm` route), `capture_args.ts` (the pw-record argument lists, the tap choice and the app pick, pure), `capture_links.ts` (the 2 s link manager), the app-capture counter (in the route's state, not at module level)

## Publishes (others may use this, and only this)
- `capture_route(deps) -> t_route_entry`: `GET /pcm?tap=track|heard|<sink>` and `tap=apps&only=a,b` / `&except=a`; `deps = { exec, quantum }`, where `quantum()` reads the graph's default quantum now
- `capture_pw_record_args(tap_node, target, quantum) -> string[]`: the argument list (pure; tested against `server_pcm_taps.json`)

## Uses
- `server/exec`: `t_exec`
- `server/http`: `t_route_entry`
- `server/chain`: `chain_list_sinks chain_default_sink`
- `shared/`: `t_pcm_headers`

## Behaviours (one test each, tests/server/capture/)
- **B1** When `tap=track`, then the target is `easyeffects_sink` if it exists, else the default sink; node `audio-hud-track` (PLAN.md rule 2).
- **B2** When `tap=heard`, then there is no `--target`, so it follows the default sink.
- **B3** When `tap` is another name, then that sink is the target and the node is `audio-hud-custom`.
- **B4** `--latency` is the graph's default quantum read when each capture starts, so a later change of the graph is followed; nothing here ever writes a quantum (PLAN.md rule 1; `server_pcm_taps.json`).
- **B5** The answer carries `x-tap`, `x-sink`, `x-sink-desc` (description URI-encoded, `%20` as a space) and the stream bytes unchanged.
- **B6** When the client goes away or `pw-record` exits, then the other one is stopped.
- **B7** When `tap=apps`, then the capture node is `audio-hud-apps-<n>` with `node.autoconnect=false` and every 2 s the chosen apps' output ports (FL/FR, MONO to both) are linked in and stale links removed (`server_pcm_apps.json`); the links stop with the capture.
- **B8** When `pw-record` cannot start, then 500.
- **B9** When `tap` is not 1-200 printable ASCII characters, then 400 and nothing is started (it is echoed in `x-tap`).
- **B10** When the client is gone before `pw-record` has started (it left while the sinks were read), then `pw-record` is stopped at once and no answer is written.

## Rules here
- Never changes PipeWire's quantum or the apps' own routing. No timer runs unless a capture is open.

## Done when
- `npm run check:folder server/capture` passes.
