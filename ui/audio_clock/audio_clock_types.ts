// ui/audio_clock: the shapes of the clock's world (deps) and of its state.
// Moved from worker.ts lines 1-17 (state).
import type { t_engine } from "../../dsp/engine/index.ts";
import type { t_transfer } from "../../dsp/transfer/index.ts";
import type { t_from_worker, t_to_worker } from "../../shared/index.ts";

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

/* what one pump needs: where to read, who gets the samples, and whether it
 * is still wanted (a newer start or heard off makes it false) */
export type t_pump =
{
	url: string;
	on_chunk: (pcm: Float32Array) => void;
	alive: () => boolean;
	status: (s: { state: string; tap?: string | null;
		sink?: string | null; desc?: string }) => void;
};

/* the last text posted for each thing that can go quiet, and whether the
 * latest tick found it equal; null = never posted since sound */
export type t_idle =
{
	sent_stats: string | null;
	sent_radar: string | null;
	sent_tempo: string | null;
	same_stats: boolean;
	same_radar: boolean;
	same_tempo: boolean;
};

export type t_clock_state =
{
	deps: t_clock_deps;
	eng: t_engine;
	heard_eng: t_engine | null;
	xfer: t_transfer | null;
	paused: boolean;
	gen: number;
	heard_gen: number;
	ms_acc: number;
	hop_acc: number;
	last_load_at: number;
	/* the cancel functions of the three output timers; empty = idle */
	cancels: (() => void)[];
	idle: t_idle;
};
