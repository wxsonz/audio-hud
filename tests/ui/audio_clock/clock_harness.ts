// Fakes for the audio clock: a stream you feed by hand, a manual timer set, a
// clock that only moves when told, and a recorder of every post (PROOF-9).
import { clock_create } from "../../../ui/audio_clock/index.ts";
import type
{
	t_clock, t_clock_deps, t_pcm_chunk, t_pcm_response,
} from "../../../ui/audio_clock/index.ts";
import type { t_from_worker } from "../../../shared/index.ts";

export type t_post = { msg: t_from_worker; transfer: ArrayBuffer[] };

export type t_fake_stream =
{
	/* a read is waiting for the next piece */
	feed: (bytes: Uint8Array) => void;
	end: () => void;
	cancelled: () => boolean;
};

type t_timer = { ms: number; fn: () => void; due: number; active: boolean };

export type t_harness =
{
	clock: t_clock;
	posts: t_post[];
	urls: string[];
	streams: t_fake_stream[];
	sleeps: number[];
	timers: t_timer[];
	headers: Record<string, string>;
	/* the next n fetches fail */
	fail_next: (n: number) => void;
	/* the next fetch answers only when release() is called */
	hold_next: () => void;
	release: () => void;
	/* timers that are not cancelled */
	armed: () => number;
	/* run the timers that are due while `ms` of wall time passes */
	advance: (ms: number) => void;
	/* call every active timer of this period once, now */
	fire: (ms: number) => void;
	of: (tag: string) => t_from_worker[];
};

export function bytes_of(f: Float32Array): Uint8Array
{
	return new Uint8Array(f.buffer.slice(
		f.byteOffset, f.byteOffset + f.byteLength));
}

/* let every pending promise of the pumps run */
export async function flush(): Promise<void>
{
	await new Promise((done) => setImmediate(done));
}

function stream_create(): { reader: t_pcm_response["body"]; s: t_fake_stream }
{
	/* 1. the reads waiting for a piece, the pieces waiting for a read */
	const waiting: ((c: t_pcm_chunk) => void)[] = [];
	const queued: t_pcm_chunk[] = [];
	let cancelled = false;
	const push = (c: t_pcm_chunk): void =>
	{
		const w = waiting.shift();

		if (w)
			w(c);
		else
			queued.push(c);
	};

	/* 2. a reader and the hand that feeds it */
	return {
		reader: {
			getReader: () => ({
				read: () => new Promise<t_pcm_chunk>((done) =>
				{
					const q = queued.shift();

					if (q)
						done(q);
					else
						waiting.push(done);
				}),
				cancel: async () =>
				{
					cancelled = true;
				},
			}),
		},
		s: {
			feed: (bytes) => push({ value: bytes, done: false }),
			end: () => push({ done: true }),
			cancelled: () => cancelled,
		},
	};
}

export function harness_create(): t_harness
{
	/* 1. what the clock leaves behind */
	const posts: t_post[] = [];
	const urls: string[] = [];
	const streams: t_fake_stream[] = [];
	const sleeps: number[] = [];
	const timers: t_timer[] = [];
	const headers: Record<string, string> = {
		"x-tap": "track", "x-sink": "sink_a", "x-sink-desc": "Speakers%20(HD)",
	};
	let now = 1000;
	let failing = 0;
	const hold = { next: false, waiting: [] as (() => void)[] };
	/* 2. its world */
	const deps: t_clock_deps =
	{
		post: (msg, transfer) => posts.push({ msg, transfer: transfer ?? [] }),
		fetch_pcm: async (url) =>
		{
			urls.push(url);
			if (hold.next)
			{
				hold.next = false;
				await new Promise<void>((go) => hold.waiting.push(go));
			}
			if (failing > 0)
			{
				failing--;
				throw new Error("down");
			}
			const st = stream_create();

			streams.push(st.s);
			return {
				ok: true,
				status: 200,
				headers: { get: (n) => headers[n] ?? null },
				body: st.reader,
			};
		},
		now_ms: () => now,
		sleep_ms: async (ms) =>
		{
			sleeps.push(ms);
		},
		every: (ms, fn) =>
		{
			const t = { ms, fn, due: now + ms, active: true };

			timers.push(t);
			return () =>
			{
				t.active = false;
			};
		},
	};

	/* 3. the clock and the hands that drive it */
	return {
		clock: clock_create(deps),
		posts,
		urls,
		streams,
		sleeps,
		timers,
		headers,
		fail_next: (n) =>
		{
			failing = n;
		},
		hold_next: () =>
		{
			hold.next = true;
		},
		release: () => hold.waiting.shift()?.(),
		armed: () => timers.filter((t) => t.active).length,
		advance: (ms) =>
		{
			for (let i = 0; i < ms; i++)
			{
				now++;
				for (const t of timers.filter((x) => x.active))
				{
					if (t.active && now >= t.due)
					{
						t.due += t.ms;
						t.fn();
					}
				}
			}
		},
		fire: (ms) =>
		{
			for (const t of timers.filter((x) => x.active && x.ms === ms))
				t.fn();
		},
		of: (tag) => posts.map((p) => p.msg).filter((m) => m.t === tag),
	};
}
