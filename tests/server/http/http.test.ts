// Tests of server/http, one per behaviour of its CONTRACT.md (PROOF-2).
// Servers listen on a free port of 127.0.0.1 and are closed by each test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import { createServer, Socket } from "node:net";
import { PassThrough } from "node:stream";
import { golden_read } from "../../golden/golden.ts";
import
{
	HTTP_BODY_LIMIT_BYTES, http_create, http_json, http_read_body,
} from "../../../server/http/index.ts";
import type { t_route_entry } from "../../../server/http/index.ts";

type t_got = { status: number; headers: Record<string, string>; body: string };

/* a free port: listen on 0, read it, close */
async function free_port(): Promise<number>
{
	const probe = createServer();

	probe.listen(0, "127.0.0.1");
	await once(probe, "listening");
	const address = probe.address();

	probe.close();
	await once(probe, "close");
	if (address === null || typeof address === "string")
		throw new Error("no port");
	return address.port;
}

async function start(routes: t_route_entry[]): Promise<[Server, number]>
{
	const port = await free_port();
	const server = http_create(port, routes);

	await once(server, "listening");
	return [server, port];
}

async function stop(server: Server): Promise<void>
{
	server.closeAllConnections();
	server.close();
	await once(server, "close");
}

/* the answer of one request, read to its end */
function read_answer(
	res: IncomingMessage, done: (got: t_got) => void): void
{
	const parts: Buffer[] = [];

	res.on("data", (c: Buffer) => parts.push(c));
	res.on("end", () => done({
		status: res.statusCode ?? 0,
		headers: res.headers as Record<string, string>,
		body: Buffer.concat(parts).toString(),
	}));
}

/* one request; `host` replaces the Host header, `origin` adds an Origin */
function send(
	port: number, method: string, path: string,
	head: { host?: string; origin?: string } = {}): Promise<t_got>
{
	return new Promise((resolve, reject) =>
	{
		/* 1. the Host and Origin headers are ours when asked */
		const headers: Record<string, string> = {};

		if (head.host !== undefined)
			headers.host = head.host;
		if (head.origin !== undefined)
			headers.origin = head.origin;
		/* 2. send, read the answer to its end */
		const options = { host: "127.0.0.1", port, method, path, headers };
		const req = request(options, (res) => read_answer(res, resolve));

		req.on("error", reject);
		req.end();
	});
}

test("B1 When the Host header is not 127.0.0.1:PORT or localhost:PORT, " +
	"then the answer is 403 forbidden", async () =>
{
	/* the golden holds the old answers: 200 for the two good hosts */
	const golden = golden_read("server_host_check") as
		Record<string, { status: number; body: string }>;
	const library = JSON.parse(golden["127.0.0.1:PORT"].body);
	const [server, port] = await start([{
		method: "GET", path: "/library",
		handler: () => http_json(200, library),
	}]);

	try
	{
		for (const [key, want] of Object.entries(golden))
		{
			const host = key.replace("PORT", String(port));
			const got = await send(port, "GET", "/library", { host });

			assert.equal(got.status, want.status, key);
			assert.equal(got.body, want.body, key);
		}
	}
	finally
	{
		await stop(server);
	}
});

test("B2 When no route matches method and path, then 404 with an " +
	"empty body", async () =>
{
	const [server, port] = await start([{
		method: "GET", path: "/",
		handler: () => ({ status: 200, body: "page" }),
	}]);

	try
	{
		const unknown = await send(port, "GET", "/nope");
		const wrong_method = await send(port, "POST", "/");

		assert.equal(unknown.status, 404);
		assert.equal(unknown.body, "");
		assert.equal(wrong_method.status, 404);
		assert.equal(wrong_method.body, "");
	}
	finally
	{
		await stop(server);
	}
});

test("B3 When a handler throws or rejects, then 500 if nothing was " +
	"sent, and the server keeps running", async () =>
{
	const [server, port] = await start([
		{
			method: "GET", path: "/throw",
			handler: () => { throw new Error("boom"); },
		},
		{
			method: "GET", path: "/reject",
			handler: () => Promise.reject(new Error("boom")),
		},
		{
			method: "GET", path: "/late",
			stream: (_req, res) =>
			{
				res.writeHead(200);
				res.write("half");
				throw new Error("after the head");
			},
		},
		{
			method: "GET", path: "/ok",
			handler: () => ({ status: 200, body: "fine" }),
		},
	]);

	try
	{
		assert.equal((await send(port, "GET", "/throw")).status, 500);
		assert.equal((await send(port, "GET", "/reject")).status, 500);
		/* the head was sent: the status stays, the reply is ended */
		const late = await send(port, "GET", "/late");

		assert.equal(late.status, 200);
		assert.equal(late.body, "half");
		const after = await send(port, "GET", "/ok");

		assert.equal(after.status, 200);
		assert.equal(after.body, "fine");
	}
	finally
	{
		await stop(server);
	}
});

test("B4 When a route path ends in /*, then it matches every path " +
	"below it; exact paths match exactly", async () =>
{
	const [server, port] = await start([
		{
			method: "GET", path: "/ui/*",
			handler: (req) => ({ status: 200, body: `ui:${req.path}` }),
		},
		{
			method: "GET", path: "/theme",
			handler: () => ({ status: 200, body: "theme" }),
		},
	]);

	try
	{
		const deep = await send(port, "GET", "/ui/a/b.ts?x=1");

		assert.equal(deep.status, 200);
		assert.equal(deep.body, "ui:/ui/a/b.ts");
		assert.equal((await send(port, "GET", "/theme")).status, 200);
		assert.equal((await send(port, "GET", "/theme/x")).status, 404);
		assert.equal((await send(port, "GET", "/themes")).status, 404);
		assert.equal((await send(port, "GET", "/uix")).status, 404);
	}
	finally
	{
		await stop(server);
	}
});

test("B5 When a stream handler is registered, then it gets the raw " +
	"req/res and the server sends nothing itself", async () =>
{
	let seen_url = "";
	const [server, port] = await start([{
		method: "GET", path: "/events",
		stream: (_req, res, url) =>
		{
			seen_url = url.pathname + url.search;
			res.writeHead(201, { "x-own": "yes" });
			res.end("mine");
		},
	}]);

	try
	{
		const got = await send(port, "GET", "/events?a=1");

		assert.equal(got.status, 201);
		assert.equal(got.headers["x-own"], "yes");
		assert.equal(got.body, "mine");
		assert.equal(seen_url, "/events?a=1");
	}
	finally
	{
		await stop(server);
	}
});

test("B6 When a client sends a malformed request, then its socket is " +
	"destroyed, not the server", async () =>
{
	const [server, port] = await start([{
		method: "GET", path: "/ok",
		handler: () => ({ status: 200, body: "fine" }),
	}]);

	try
	{
		const sock = new Socket();
		const chunks: Buffer[] = [];

		sock.on("data", (c: Buffer) => chunks.push(c));
		sock.connect(port, "127.0.0.1");
		await once(sock, "connect");
		sock.write("this is not http\r\n\r\n");
		await once(sock, "close");
		/* destroyed: no 400 answer was written */
		assert.equal(Buffer.concat(chunks).length, 0);
		assert.equal((await send(port, "GET", "/ok")).body, "fine");
	}
	finally
	{
		await stop(server);
	}
});

test("http_json is JSON with cache-control no-store", () =>
{
	const reply = http_json(201, { a: [1, 2] });

	assert.equal(reply.status, 201);
	assert.deepEqual(reply.headers, {
		"content-type": "application/json",
		"cache-control": "no-store",
	});
	assert.equal(reply.body, "{\"a\":[1,2]}");
});

test("http_read_body reads the body, and cuts it at the limit", async () =>
{
	const whole = new PassThrough();
	const cut = new PassThrough();
	const small = http_read_body(whole as unknown as IncomingMessage, 100);
	const limited = http_read_body(cut as unknown as IncomingMessage, 10);

	whole.end("hello");
	cut.write("12345");
	cut.write("67890");
	cut.end("abc");
	assert.equal(await small, "hello");
	/* the chunk that reaches the limit and later ones are dropped */
	assert.equal(await limited, "12345");
	assert.equal(HTTP_BODY_LIMIT_BYTES, 8 * 1024 * 1024);
});

test("http_read_body keeps a character whole when a chunk ends inside it",
	async () =>
{
	const req = new PassThrough();
	const body = http_read_body(req as unknown as IncomingMessage, 100);
	const bytes = Buffer.from("{\"title\":\"夜に駆ける\"}");

	/* 1. the cut falls inside the 3 bytes of 夜 */
	req.write(bytes.subarray(0, 11));
	req.end(bytes.subarray(11));
	assert.equal(await body, "{\"title\":\"夜に駆ける\"}");
});

test("B7 When a request carries an Origin that is not this server's, then "
	+ "403, unless the route is cross_origin; no Origin passes", async () =>
{
	/* 1. a route that posts, and one a foreign page may read */
	const routes: t_route_entry[] = [
		{ method: "POST", path: "/log", handler: () => http_json(200, {}) },
		{
			method: "GET", path: "/theme", cross_origin: true,
			handler: () => http_json(200, {}),
		},
	];
	const [server, port] = await start(routes);
	const post = (origin?: string): Promise<t_got> =>
		send(port, "POST", "/log", { origin });

	try
	{
		/* 2. a foreign page is refused; this server's page and programs pass */
		assert.equal((await post("https://evil.example")).status, 403);
		assert.equal((await post("null")).status, 403);
		assert.equal((await post(`http://127.0.0.1:${port}`)).status, 200);
		assert.equal((await post(`http://localhost:${port}`)).status, 200);
		assert.equal((await post()).status, 200);
		/* 3. the cross_origin route answers any page */
		const theme = await send(port, "GET", "/theme",
			{ origin: "https://xpui.app.spotify.com" });

		assert.equal(theme.status, 200);
	}
	finally
	{
		await stop(server);
	}
});
