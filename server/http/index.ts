// server/http: Host check, routing and replies for the local server.
// Moved from server.ts lines 381-395, 555-563. Contract: CONTRACT.md.
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { t_method } from "../../shared/index.ts";

export const HTTP_BODY_LIMIT_BYTES = 8 << 20;

export type t_request =
{
	method: string;
	path: string;
	query: URLSearchParams;
	headers: IncomingMessage["headers"];
	body: () => Promise<string>;
};

export type t_reply =
{
	status: number;
	headers?: Record<string, string>;
	body?: string | Buffer;
};

export type t_handler =
	(req: t_request) => Promise<t_reply> | t_reply;

/* streams (/pcm, /events) write the response themselves */
export type t_stream_handler =
	(req: IncomingMessage, res: ServerResponse, url: URL)
		=> void | Promise<void>;

export type t_route_entry =
{
	method: t_method;
	/* exact, or a prefix ending in "/*" */
	path: string;
	handler?: t_handler;
	stream?: t_stream_handler;
};

export function http_create(
	port: number, routes: readonly t_route_entry[]): Server
{
	throw new Error("not built yet");
}

export function http_json(status: number, body: unknown): t_reply
{
	const headers = {
		"content-type": "application/json",
		"cache-control": "no-store",
	};

	return { status, headers, body: JSON.stringify(body) };
}

export function http_read_body(
	req: IncomingMessage, limit_bytes: number): Promise<string>
{
	/* 1. collect the body, cut at the limit */
	return new Promise((resolve) =>
	{
		let text = "";
		let seen = 0;

		req.on("data", (chunk: Buffer) =>
		{
			seen += chunk.length;
			if (seen < limit_bytes)
				text += chunk.toString();
		});
		/* 2. a broken request is an empty body */
		req.on("end", () => resolve(text));
		req.on("error", () => resolve(""));
	});
}
