// dsp/engine: PCM in, columns, lane points and track stats out, on the audio
// clock.
// Moved from dsp.ts lines 162-1065 (class Engine). Contract: CONTRACT.md.
import type
{
	t_cols, t_lane, t_radar, t_stats, t_tempo_view,
} from "../../shared/index.ts";

export type t_engine = { readonly kind: "engine" };

export type t_engine_opts = { spectral?: boolean };

export function engine_create(opts: t_engine_opts): t_engine
{
	throw new Error("not built yet");
}

export function engine_push(e: t_engine, pcm: Float32Array): void
{
	throw new Error("not built yet");
}

export function engine_set_gain_db(e: t_engine, db: number): void
{
	throw new Error("not built yet");
}

export function engine_reset(e: t_engine): void
{
	throw new Error("not built yet");
}

export function engine_snapshot(e: t_engine): t_stats
{
	throw new Error("not built yet");
}

export function engine_tempo_view(e: t_engine): t_tempo_view
{
	throw new Error("not built yet");
}

export function engine_take_cols(e: t_engine): t_cols | null
{
	throw new Error("not built yet");
}

export function engine_take_odf(e: t_engine): Float32Array | null
{
	throw new Error("not built yet");
}

export function engine_take_lanes(e: t_engine): t_lane[]
{
	throw new Error("not built yet");
}

export function engine_radar(e: t_engine): t_radar
{
	throw new Error("not built yet");
}

export function engine_long_term_db(e: t_engine): Float32Array
{
	throw new Error("not built yet");
}

export function engine_hops(e: t_engine): number
{
	throw new Error("not built yet");
}

export function engine_loudness_range(e: t_engine): [number, number, number]
{
	throw new Error("not built yet");
}

export function engine_is_silent(e: t_engine): boolean
{
	throw new Error("not built yet");
}
