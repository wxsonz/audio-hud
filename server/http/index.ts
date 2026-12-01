// server/http: Host check, routing and replies for the local server.
// Moved from server.ts lines 381-395, 555-563. Contract: CONTRACT.md.
export { http_create, http_json, http_read_body, HTTP_BODY_LIMIT_BYTES }
	from "./http.ts";
export type
{
	t_handler, t_reply, t_request, t_route_entry, t_stream_handler,
} from "./http.ts";
