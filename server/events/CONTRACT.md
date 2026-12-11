# CONTRACT: server/events/

## Job
Keep the open event streams: send each client the latest of every event on connect and every change after.

## Owns
- `events.ts`: the client set and the latest payload per event name

## Publishes (others may use this, and only this)
- `events_create() -> t_events`
- `t_events.publish(name, json_text)`: remember it as the latest and send it to every client
- `t_events.latest(name) -> string | null`
- `t_events.client_count() -> number`
- `t_events.on_connect(fn)`: `fn` runs after a client has its replay (for the owners that refresh on demand)
- `t_events.route() -> t_route_entry`: `GET /events`

## Uses
- `server/http`: `t_route_entry`
- `shared/`: `t_event_name`

## Behaviours (one test each, tests/server/events/)
- **B1** When a client connects, then it gets `: hi`, then the latest `boot`, `now`, `chain`, `vis`, `theme`, `update`, `look` that exist, in that order, then `on_connect` callbacks run.
- **B2** When `publish` is called, then every connected client gets `event: <name>\ndata: <json>\n\n`.
- **B3** When a client disconnects, then it is dropped and `client_count` goes down.
- **B4** When no client is connected, then no timer runs (no ping, no wake-up): idle costs zero.
- **B5** When at least one client is connected, then a `: ping` comment goes out every 15 s.
- **B6** When writing to a client throws, then that client is dropped and the others still get the event.

## Rules here
- FLOW-1: only this folder writes the latest-payload table. Others call `publish`.

## Done when
- `npm run check:folder server/events` passes.
