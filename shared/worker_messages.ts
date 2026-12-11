// Messages between the page and its audio worker (ui/audio_clock).
// One union per direction; every message has a `t` tag. FIELDS.md has units.
import type { t_cols, t_lane, t_stats, t_tempo_view } from "./analysis.ts";

/* page -> worker */
export type t_to_worker =
	/* open the capture: `q` is a /pcm query like "tap=apps&only=a,b" */
	| { t: "start"; q: string }
	/* a new track starts: reset the per-track scope */
	| { t: "reset" }
	/* volume compensation to add back, dB */
	| { t: "gain"; db: number }
	| { t: "pause"; on: boolean }
	/* open or close the second stream (the `heard` tap) */
	| { t: "heard"; on: boolean }
	/* how much tone and balance smooth: a name of TONE_SMOOTH */
	| { t: "smooth"; name: string }
	/* the spectrogram's three tiers shown at one moment (engine_set_align) */
	| { t: "align"; on: boolean };

export type t_stream_status =
{
	which: "track" | "heard";
	/* live | reconnecting | off */
	state: string;
	tap?: string | null;
	sink?: string | null;
	desc?: string;
};

export type t_dsp_load =
{
	/* fraction of one core the engine used since the last stats message */
	load: number;
	/* ms of engine time per hop */
	dspMs: number;
	heard: {
		M: number; S: number; I: number; TP: number; TPmax: number;
	} | null;
};

/* worker -> page */
export type t_from_worker =
	/* transferred, at most 60 Hz; not sent while the engine is silent */
	| ({ t: "cols" } & t_cols)
	| { t: "radar"; x: Float32Array; y: Float32Array; lev: Float32Array }
	/* new onset-function values, 93.75 per second */
	| { t: "odf"; v: Float32Array }
	/* 10 Hz; `lt` = long-term spectrum, dB per row */
	| { t: "stats"; s: t_stats; lt: Float32Array; x: t_dsp_load }
	| { t: "lane"; v: t_lane[] }
	/* 2 Hz */
	| ({ t: "tempo" } & t_tempo_view)
	/* 2 Hz, only while the second stream is open */
	| { t: "ee"; h: Float32Array; coh: Float32Array; delayMs: number }
	| ({ t: "status" } & t_stream_status);
