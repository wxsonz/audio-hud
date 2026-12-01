// ui/audio_clock: the Web Worker entry, the only file that touches `self`.
// The page starts it with new Worker("/ui/audio_clock/worker_entry.ts", ...).
import { clock_create } from "./audio_clock.ts";
import type { t_pcm_response } from "./audio_clock_types.ts";
import type { t_to_worker } from "../../shared/index.ts";

const clock = clock_create({
	post: (msg, transfer) => self.postMessage(msg, transfer ?? []),
	fetch_pcm: (url) => fetch(url, { cache: "no-store" }) as
		Promise<t_pcm_response>,
	now_ms: () => performance.now(),
	sleep_ms: (ms) => new Promise((done) => setTimeout(done, ms)),
	every: (ms, fn) =>
	{
		const id = setInterval(fn, ms);

		return () => clearInterval(id);
	},
});

self.onmessage = (ev: MessageEvent<t_to_worker>): void =>
{
	clock.handle(ev.data);
};
