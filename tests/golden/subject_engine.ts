// The code the engine goldens run against. When dsp/engine is built, only
// this file changes (point it at dsp/engine/index.ts); the goldens must not.
import { Engine } from "../../dsp.ts";
import type { Lane, TempoView, Stats } from "../../dsp.ts";

export type t_engine = Engine;
export type t_cols =
{
	n: number;
	db: Float32Array;
	dx: Int8Array;
	dy: Int8Array;
};
export type t_radar = { x: Float32Array; y: Float32Array; lev: Float32Array };

export function subject_engine_create(spectral: boolean): t_engine
{
	return new Engine({ spectral });
}

export function subject_engine_push(e: t_engine, pcm: Float32Array): void
{
	e.push(pcm);
}

export function subject_engine_set_gain_db(e: t_engine, db: number): void
{
	e.setGainDb(db);
}

export function subject_engine_reset(e: t_engine): void
{
	e.reset();
}

export function subject_engine_snapshot(e: t_engine): Stats
{
	return e.snapshot();
}

export function subject_engine_take_cols(e: t_engine): t_cols | null
{
	return e.takeCols();
}

export function subject_engine_take_odf(e: t_engine): Float32Array | null
{
	return e.takeOdf();
}

export function subject_engine_take_lanes(e: t_engine): Lane[]
{
	return e.takeLanes();
}

export function subject_engine_tempo_view(e: t_engine): TempoView
{
	return e.tempoView();
}

/* what worker.ts posts as "radar": copies of the three arrays */
export function subject_engine_radar(e: t_engine): t_radar
{
	const x = e.radarX.slice();
	const y = e.radarY.slice();

	return { x, y, lev: e.radarLev.slice() };
}

/* what worker.ts posts as "lt": long-term spectrum in dB per row */
export function subject_engine_long_term(e: t_engine): Float32Array
{
	return Float32Array.from(e.lt, (p) => 10 * Math.log10(p + 1e-20));
}

export function subject_engine_hops(e: t_engine): number
{
	return e.hops;
}

export function subject_engine_loudness_range(
	e: t_engine): [number, number, number]
{
	return e.loudnessRange();
}
