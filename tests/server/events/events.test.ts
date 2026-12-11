// Tests of server/events, one per behaviour of its CONTRACT.md (PROOF-2).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { events_create } from "../../../server/events/index.ts";
import type { t_events } from "../../../server/events/index.ts";

/* a fake stream: records what is written; break_socket makes writes throw */
type t_client =
{
	res: ServerResponse;
	sent: string[];
	hang_up: () => void;
	break_socket: () => void;
};

function make_client(): t_client
{
	/* 1. the recorded writes, the close hooks and the broken flag */
	const sent: string[] = [];
	const on_close: (() => void)[] = [];
	const state = { broken: false };
	/* 2. the response: writes are recorded, or throw once broken */
	const fake = {
		writeHead: () => undefined,
		write: (text: string): boolean =>
		{
			if (state.broken)
				throw new Error("socket gone");
			sent.push(text);
			return true;
		},
		on: (_name: string, fn: () => void): void =>
		{
			on_close.push(fn);
		},
	};
	return {
		res: fake as unknown as ServerResponse,
		sent,
		hang_up: () => on_close.forEach((fn) => fn()),
		break_socket: () =>
		{
			state.broken = true;
		},
	};
}

/* open a /events stream for the client, as the http server would */
function connect(events: t_events, client: t_client): void
{
	const stream = events.route().stream;
	assert.ok(stream, "/events is a stream route");
	stream({} as IncomingMessage, client.res,
		new URL("http://127.0.0.1/events"));
}

function frame(name: string, data: string): string
{
	return `event: ${name}\ndata: ${data}\n\n`;
}

test(
	"B1 When a client connects, then it gets : hi, then the latest " +
	"boot, now, chain, vis, theme, update, look that exist, in that " +
	"order, then on_connect runs",
	() =>
{
	const events = events_create();
	const client = make_client();
	const seen: number[] = [];

	events.publish("look", '{"main":{}}');
	events.publish("update", '{"version":"1.2.0"}');
	events.publish("vis", '{"on":true}');
	events.publish("now", '{"title":"a"}');
	events.publish("boot", '{"id":"x"}');
	events.on_connect(() => seen.push(client.sent.length));
	connect(events, client);
	assert.deepEqual(client.sent, [
		": hi\n\n",
		frame("boot", '{"id":"x"}'),
		frame("now", '{"title":"a"}'),
		frame("vis", '{"on":true}'),
		frame("update", '{"version":"1.2.0"}'),
		frame("look", '{"main":{}}'),
	]);
	/* the hook ran after the six writes of the replay */
	assert.deepEqual(seen, [6]);
});

test("B2 When publish is called, then every connected client gets it", () =>
{
	const events = events_create();
	const first = make_client();
	const second = make_client();
	const data = '{"stream":null}';

	connect(events, first);
	connect(events, second);
	events.publish("chain", data);
	assert.equal(first.sent.at(-1), frame("chain", data));
	assert.equal(second.sent.at(-1), frame("chain", data));
	assert.equal(events.latest("chain"), data);
});

test("B3 When a client disconnects, then it is dropped, count goes down", () =>
{
	const events = events_create();
	const gone = make_client();
	const kept = make_client();

	connect(events, gone);
	connect(events, kept);
	assert.equal(events.client_count(), 2);
	gone.hang_up();
	assert.equal(events.client_count(), 1);
	events.publish("vis", '{"on":false}');
	assert.equal(gone.sent.length, 1, "only the hello, none after the drop");
	assert.equal(kept.sent.at(-1), frame("vis", '{"on":false}'));
});

test("B4 When no client is connected, then no timer runs", () =>
{
	const set = mock.method(globalThis, "setInterval");
	const clear = mock.method(globalThis, "clearInterval");

	try
	{
		const events = events_create();

		assert.equal(set.mock.callCount(), 0, "no client: no timer at create");
		const client = make_client();

		connect(events, client);
		assert.equal(set.mock.callCount(), 1, "first client starts the ping");
		client.hang_up();
		assert.equal(clear.mock.callCount(), 1, "the last client stops it");
	}
	finally
	{
		set.mock.restore();
		clear.mock.restore();
	}
});

test("B5 When a client is connected, then a : ping goes out every 15 s", () =>
{
	mock.timers.enable({ apis: ["setInterval"] });
	try
	{
		const events = events_create();
		const client = make_client();

		connect(events, client);
		assert.equal(client.sent.length, 1, "only the hello so far");
		mock.timers.tick(14999);
		assert.equal(client.sent.length, 1, "no ping before 15 s");
		mock.timers.tick(1);
		assert.equal(client.sent.at(-1), ": ping\n\n");
		mock.timers.tick(15000);
		assert.equal(client.sent.length, 3, "one more ping every 15 s");
	}
	finally
	{
		mock.timers.reset();
	}
});

test(
	"B6 When writing to a client throws, then it is dropped, others get it",
	() =>
{
	const events = events_create();
	const broken = make_client();
	const healthy = make_client();

	connect(events, broken);
	connect(events, healthy);
	broken.break_socket();
	events.publish("now", '{"title":"b"}');
	assert.equal(events.client_count(), 1, "the broken client is dropped");
	assert.equal(healthy.sent.at(-1), frame("now", '{"title":"b"}'));
	events.publish("vis", '{"on":true}');
	assert.equal(healthy.sent.at(-1), frame("vis", '{"on":true}'));
});
