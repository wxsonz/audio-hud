// Drive an engine the way worker.ts does, but on a fixed schedule so the
// result is repeatable: one 100 ms chunk, then the 16 ms / 100 ms / 500 ms
// outputs of that chunk. Everything the page receives is recorded.
import { golden_sha } from "./golden.ts";
import * as subject from "./subject_engine.ts";

export const CHUNK_FRAMES = 4800;
export const CHECKPOINT_EVERY = 10;

export type t_control =
{
	at_chunk: number;
	kind: "gain" | "reset";
	db?: number;
};

export type t_scenario =
{
	name: string;
	pcm: Float32Array;
	spectral: boolean;
	full_cols?: boolean;
	controls?: t_control[];
};

export function run_scenario(sc: t_scenario): Record<string, unknown>
{
	/* 1. the engine and everything the page would receive */
	const e = subject.subject_engine_create(sc.spectral);
	const frames = sc.pcm.length / 2;
	const chunks = Math.ceil(frames / CHUNK_FRAMES);
	const cols_digest: unknown[] = [];
	const cols_full: unknown[] = [];
	const radar_digest: unknown[] = [];
	const odf: number[] = [];
	const lanes: unknown[] = [];
	const checkpoints: unknown[] = [];

	for (let c = 0; c < chunks; c++)
	{
		for (const ctl of sc.controls ?? [])
		{
			if (ctl.at_chunk !== c)
				continue;
			if (ctl.kind === "gain")
				subject.subject_engine_set_gain_db(e, ctl.db ?? 0);
			else
				subject.subject_engine_reset(e);
		}
		/* 2. the chunk, then the outputs of one worker tick */
		const from = c * CHUNK_FRAMES * 2;
		const to = Math.min(sc.pcm.length, from + CHUNK_FRAMES * 2);

		subject.subject_engine_push(e, sc.pcm.subarray(from, to));
		/* "16 ms" outputs */
		const cols = subject.subject_engine_take_cols(e);

		if (cols)
		{
			cols_digest.push({
				n: cols.n,
				db: golden_sha(cols.db),
				dx: golden_sha(cols.dx),
				dy: golden_sha(cols.dy),
			});
			if (sc.full_cols)
				cols_full.push(cols);
		}
		const radar = subject.subject_engine_radar(e);

		radar_digest.push({
			x: golden_sha(radar.x),
			y: golden_sha(radar.y),
			lev: golden_sha(radar.lev),
		});
		const o = subject.subject_engine_take_odf(e);

		if (o)
			odf.push(...o);
		/* "100 ms" outputs */
		const lt = subject.subject_engine_long_term(e);
		const lane = subject.subject_engine_take_lanes(e);

		lanes.push(...lane);
		if ((c + 1) % CHECKPOINT_EVERY === 0)
		{
			checkpoints.push({
				chunk: c + 1,
				stats: subject.subject_engine_snapshot(e),
				lt_db_sha: golden_sha(lt),
				/* "500 ms" outputs */
				tempo: subject.subject_engine_tempo_view(e),
			});
		}
	}
	/* 3. the record */
	return {
		name: sc.name,
		frames,
		spectral: sc.spectral,
		chunks,
		hops: subject.subject_engine_hops(e),
		cols_digest,
		cols_full: sc.full_cols ? cols_full : undefined,
		radar_digest,
		odf,
		lanes,
		checkpoints,
		final: {
			stats: subject.subject_engine_snapshot(e),
			tempo: subject.subject_engine_tempo_view(e),
			lt_db: subject.subject_engine_long_term(e),
			radar: subject.subject_engine_radar(e),
			loudness_range: subject.subject_engine_loudness_range(e),
		},
	};
}
