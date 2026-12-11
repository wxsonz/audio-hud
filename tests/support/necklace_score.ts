// Scores the rhythm necklace end to end on the labelled loops (necklace_loops):
// feed a scene to a real engine and compare what the page would show with the
// truth. Ported from the necklace lab's run.ts.
import
{
	engine_create, engine_push, engine_snapshot, engine_tempo_view,
} from "../../dsp/engine/index.ts";
import type { t_engine } from "../../dsp/engine/index.ts";
import type { t_neck } from "../../shared/index.ts";
import { GROOVES, loops_render } from "./necklace_loops.ts";
import type { t_scene } from "./necklace_loops.ts";

export type t_score =
{
	/* mean F1 of the lit steps against the truth over the 3 bands, at the
	 * best joint rotation (rotation-free: the input side alone) */
	f1: number;
	/* the necklace's own rotation is a best one (the downbeat) */
	rot_ok: boolean;
	/* the final groove name is right */
	groove_ok: boolean;
	/* the share of the once-a-second views of the last 12 s with the right
	 * name: what the user sees */
	groove_share: number;
	groove: string;
	/* the largest distance, in beats, of the bar start from the tempo's
	 * beat over those views (necklace_bar_off) */
	bar_off: number;
};

function score_f1(found: number[], truth: number[]): number
{
	if (!found.length && !truth.length)
		return 1;
	const tp = found.filter((k) => truth.includes(k)).length;

	const n = found.length + truth.length;

	return n ? (2 * tp) / n : 0;
}

/* mean F1 over the bands with the found steps moved by `r` */
function score_at(neck: t_neck, truth: number[][], r: number): number
{
	let s = 0;

	for (let b = 0; b < 3; b++)
		s += score_f1(
			neck.active[b].map((k) => (k + r) % neck.steps), truth[b]);
	return s / 3;
}

export function necklace_score_view(
	neck: t_neck | null, truth: number[][], groove: string):
	Omit<t_score, "groove_share" | "bar_off">
{
	if (!neck)
		return { f1: 0, rot_ok: false, groove_ok: false, groove: "(none)" };
	/* 1. the best rotation, and whether the necklace's own is one */
	let best = 0;

	for (let r = 0; r < neck.steps; r++)
		best = Math.max(best, score_at(neck, truth, r));
	return {
		f1: best,
		rot_ok: best > 0 && score_at(neck, truth, 0) >= best - 1e-9,
		groove_ok: neck.groove === groove,
		groove: neck.groove || "(none)",
	};
}

/* how far, in beats (0 to 0.5), the necklace's bar start is from the tempo
 * view's beat now; 1 when either is missing */
export function necklace_bar_off(e: t_engine): number
{
	const neck = engine_snapshot(e).neck, tempo = engine_tempo_view(e);
	const P = tempo.period;

	if (!neck || !Number.isFinite(tempo.sinceBeat) || !Number.isFinite(P))
		return 1;
	const d = (((neck.sinceBar - tempo.sinceBeat) % P) + P) % P;

	return Math.min(d, P - d) / P;
}

/* feed one scene in quarter seconds and look at the necklace every second of
 * the last 12 s, and at the end */
export function necklace_run_scene(s: t_scene): t_score
{
	/* 1. the audio, the engine, the counters */
	const { audio, truth } = loops_render(s);
	const e = engine_create({});
	const quarter = 48000 * 2 / 4;
	let ok = 0, n = 0, bar_off = 0;

	/* 2. a view per second near the end counts towards the share */
	for (let i = 0; i < audio.length; i += quarter)
	{
		engine_push(e, audio.subarray(i, Math.min(audio.length, i + quarter)));
		const t_s = (i + quarter) / (48000 * 2);

		if (t_s > s.seconds - 12 && Number.isInteger(t_s))
		{
			n++;
			if (engine_snapshot(e).neck?.groove === s.groove.name)
				ok++;
			bar_off = Math.max(bar_off, necklace_bar_off(e));
		}
	}
	const sc = necklace_score_view(
		engine_snapshot(e).neck, truth, s.groove.name);

	return { ...sc, groove_share: n ? ok / n : 0, bar_off };
}

/* the quick set: 5 grooves x {drums alone, dense mix} at 113.4 BPM, and the
 * 5 hard cases (accented beat 3, ghost snares, kick click) on the mix */
export function necklace_quick_scenes(): t_scene[]
{
	/* 1. the plain grooves */
	const out: t_scene[] = [];
	const base = { seconds: 24, accent3: 1, ghosts: 0, click: 0, seed: 1 };

	for (const groove of GROOVES)
	{
		for (const mask of [0, 2] as const)
			out.push({ ...base, groove, bpm: 113.4, mask });
	}
	/* 2. the hard cases */
	for (const groove of GROOVES)
		out.push({
			...base, groove, bpm: 113.4, mask: 1, accent3: 1.6, ghosts: 2,
			click: 0.6, seed: 2,
		});
	return out;
}

/* the mean of a score over a set of scenes */
export function necklace_means(r: t_score[]):
	{ f1: number; rot: number; groove: number; share: number }
{
	const mean = (f: (x: t_score) => number): number =>
		r.reduce((a, x) => a + f(x), 0) / r.length;

	return {
		f1: mean((x) => x.f1),
		rot: mean((x) => +x.rot_ok),
		groove: mean((x) => +x.groove_ok),
		share: mean((x) => x.groove_share),
	};
}
