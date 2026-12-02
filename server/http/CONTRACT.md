# CONTRACT: server/http/

## Job
Accept local HTTP requests: check the Host header, route by method and path, and send replies.

## Owns
- `http.ts`

## Publishes (others may use this, and only this)
- `http_create(port, routes) -> Server`: listens on 127.0.0.1; every request first passes the Host check (`127.0.0.1:PORT` or `localhost:PORT`, else 403 `forbidden`)
- types `t_route_entry`, `t_request`, `t_reply`, `t_handler`, `t_stream_handler`
- `http_json(status, body) -> t_reply`: JSON with `cache-control: no-store`
- `http_read_body(req, limit_bytes) -> Promise<string>`: at most `HTTP_BODY_LIMIT_BYTES` (8 MiB); more is cut, not an error

## Uses
- `shared/`: `t_route`

## Behaviours (one test each, tests/server/http/)
- **B1** When the Host header is not `127.0.0.1:PORT` or `localhost:PORT`, then the answer is 403 `forbidden` (`tests/golden/data/server_host_check.json`).
- **B2** When no route matches method and path, then 404 with an empty body.
- **B3** When a handler throws or rejects, then 500 if nothing was sent, and the server keeps running.
- **B4** When a route path ends in `/*`, then it matches every path below it; exact paths match exactly.
- **B5** When a stream handler is registered, then it gets the raw `req`/`res` and the server sends nothing itself.
- **B6** When a client sends a malformed request, then its socket is destroyed, not the server.
- **B7** When a request carries an `Origin` that is not `http://127.0.0.1:PORT` or `http://localhost:PORT`, then 403 `forbidden`, unless its route is `cross_origin` (only `/theme`, which the Spotify pane reads); a request with no `Origin` (Simple Grid's QML, curl) passes. A web page you visit cannot post plays, start a capture or pin `vis`.

## Rules here
- Knows nothing about audio-hud routes: `server/main.ts` lists them. No file or process access.

## Done when
- `npm run check:folder server/http` passes.
