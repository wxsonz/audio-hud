// The code the engine goldens run against: dsp/engine, with the shapes of the
// old Engine (the columns lose first_hop, which the old code did not have).
import
{
	engine_create, engine_hops, engine_long_term_db, engine_loudness_range,
	engine_push, engine_radar, engine_reset, engine_set_gain_db,
	engine_snapshot, engine_take_cols, engine_take_lanes, engine_take_odf,
	engine_tempo_view,
} from "../../dsp/engine/index.ts";
import type { t_engine } from "../../dsp/engine/index.ts";
import type
{
	t_lane, t_radar, t_stats, t_tempo_view,
} from "../../shared/index.ts";

export type { t_engine, t_radar };
export type t_cols =
{
	n: number;
	db: Float32Array;
	dx: Int8Array;
	dy: Int8Array;
};

export function subject_engine_create(spectral: boolean): t_engine
{
	return engine_create({ spectral });
}

export function subject_engine_push(e: t_engine, pcm: Float32Array): void
{
	engine_push(e, pcm);
}

export function subject_engine_set_gain_db(e: t_engine, db: number): void
{
	engine_set_gain_db(e, db);
}

export function subject_engine_reset(e: t_engine): void
{
	engine_reset(e);
}

export function subject_engine_snapshot(e: t_engine): t_stats
{
	return engine_snapshot(e);
}

/* the old shape: no first_hop */
export function subject_engine_take_cols(e: t_engine): t_cols | null
{
	const cols = engine_take_cols(e);

	if (!cols)
		return null;
	return { n: cols.n, db: cols.db, dx: cols.dx, dy: cols.dy };
}

export function subject_engine_take_odf(e: t_engine): Float32Array | null
{
	return engine_take_odf(e);
}

export function subject_engine_take_lanes(e: t_engine): t_lane[]
{
	return engine_take_lanes(e);
}

export function subject_engine_tempo_view(e: t_engine): t_tempo_view
{
	return engine_tempo_view(e);
}

/* what worker.ts posts as "radar": copies of the three arrays */
export function subject_engine_radar(e: t_engine): t_radar
{
	return engine_radar(e);
}

/* what worker.ts posts as "lt": long-term spectrum in dB per row */
export function subject_engine_long_term(e: t_engine): Float32Array
{
	return engine_long_term_db(e);
}

export function subject_engine_hops(e: t_engine): number
{
	return engine_hops(e);
}

export function subject_engine_loudness_range(
	e: t_engine): [number, number, number]
{
	return engine_loudness_range(e);
}
