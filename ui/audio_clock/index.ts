// ui/audio_clock: the worker that runs the engine on the audio clock and
// posts results.
// Moved from worker.ts (all 108 lines). Contract: CONTRACT.md.
import type
{
	t_from_worker, t_to_worker,
} from "../../shared/index.ts";

export type t_pcm_chunk = { value?: Uint8Array; done: boolean };

export type t_pcm_reader =
{
	read: () => Promise<t_pcm_chunk>;
	cancel: () => Promise<void>;
};

export type t_pcm_body = { getReader: () => t_pcm_reader };

/* the part of fetch() the pump reads */
export type t_pcm_response =
{
	ok: boolean;
	status: number;
	headers: { get: (name: string) => string | null };
	body: t_pcm_body | null;
};

export type t_clock_deps =
{
	post: (msg: t_from_worker, transfer?: ArrayBuffer[]) => void;
	fetch_pcm: (url: string) => Promise<t_pcm_response>;
	now_ms: () => number;
	sleep_ms: (ms: number) => Promise<void>;
	/* call fn every ms until the returned function is called */
	every: (ms: number, fn: () => void) => () => void;
};

export type t_clock = { handle: (msg: t_to_worker) => void };

export function clock_create(deps: t_clock_deps): t_clock
{
	throw new Error("not built yet");
}
