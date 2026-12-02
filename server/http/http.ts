// Host check, routing and replies for the local server. Contract: CONTRACT.md.
import { createServer } from "node:http";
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
	/* a page on another origin may ask this route (it sets its own CORS
	 * headers); every other route refuses a foreign Origin */
	cross_origin?: boolean;
};

/* a route matches its method and its path; "/dir/*" matches below "/dir/" */
function http_route_matches(
	route: t_route_entry, method: string, path: string): boolean
{
	if (route.method !== method)
		return false;
	if (!route.path.endsWith("/*"))
		return route.path === path;
	return path.startsWith(route.path.slice(0, -1));
}

function http_route_find(
	routes: readonly t_route_entry[], method: string,
	path: string): t_route_entry | undefined
{
	return routes.find((r) => http_route_matches(r, method, path));
}

function http_send(res: ServerResponse, reply: t_reply): void
{
	res.writeHead(reply.status, reply.headers ?? {});
	res.end(reply.body);
}

/* the names this server answers to, as Host and as Origin */
type t_local =
{
	hosts: ReadonlySet<string>;
	origins: ReadonlySet<string>;
};

async function http_serve(
	routes: readonly t_route_entry[], local: t_local,
	req: IncomingMessage, res: ServerResponse): Promise<void>
{
	/* 1. only the two local host names may talk to us */
	if (!local.hosts.has(String(req.headers.host ?? "")))
	{
		res.writeHead(403).end("forbidden");
		return;
	}

	/* 2. find the route; no route is an empty 404 */
	const url = new URL(req.url ?? "/", "http://localhost");
	const method = req.method ?? "GET";
	const route = http_route_find(routes, method, url.pathname);

	if (route === undefined)
	{
		res.writeHead(404).end();
		return;
	}
	/* 3. a page of another site (a browser sends its Origin) may not post,
	 * record or log here; programs that send no Origin may */
	const origin = req.headers.origin;

	if (origin !== undefined && !local.origins.has(origin)
		&& !route.cross_origin)
	{
		res.writeHead(403).end("forbidden");
		return;
	}

	/* 4. a stream handler writes the response itself */
	if (route.stream !== undefined)
	{
		await route.stream(req, res, url);
		return;
	}

	/* 5. a plain handler returns the reply */
	if (route.handler === undefined)
	{
		res.writeHead(404).end();
		return;
	}
	const request: t_request = {
		method,
		path: url.pathname,
		query: url.searchParams,
		headers: req.headers,
		body: () => http_read_body(req, HTTP_BODY_LIMIT_BYTES),
	};

	http_send(res, await route.handler(request));
}

/* a failed handler is a 500 when nothing was sent; the server goes on */
function http_fail(res: ServerResponse): void
{
	try
	{
		if (!res.headersSent)
			res.writeHead(500);
		res.end();
	}
	catch
	{
		/* the socket is already gone */
	}
}

export function http_create(
	port: number, routes: readonly t_route_entry[]): Server
{
	/* 1. the server: every request goes through the Host check */
	const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
	const local: t_local = {
		hosts,
		origins: new Set([...hosts].map((h) => `http://${h}`)),
	};
	const server = createServer((req, res) =>
	{
		http_serve(routes, local, req, res).catch(() => http_fail(res));
	});

	/* 2. a malformed request costs its own socket, not the server */
	server.on("clientError", (_e, sock) =>
	{
		try
		{
			sock.destroy();
		}
		catch
		{
			/* already destroyed */
		}
	});
	/* 3. local only */
	server.listen(port, "127.0.0.1");
	return server;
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
	/* 1. collect the bytes, cut at the limit; decode once at the end, so a
	 * character split across two chunks stays whole */
	return new Promise((resolve) =>
	{
		const chunks: Buffer[] = [];
		let seen = 0;

		req.on("data", (chunk: Buffer) =>
		{
			seen += chunk.length;
			if (seen < limit_bytes)
				chunks.push(chunk);
		});
		/* 2. a broken request is an empty body */
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		req.on("error", () => resolve(""));
	});
}
