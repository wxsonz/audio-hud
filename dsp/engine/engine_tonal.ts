// Whether the sound holds notes at all: how peaky the fine spectrum is inside
// half-octave bands (noise fills a band evenly; a note stands out of it), and
// whether its peaks sit on one grid of 12 notes (those of drums sit anywhere).
import { HOP, RATE } from "../../shared/index.ts";
import { lib_ease } from "../../lib/index.ts";
import type { t_engine } from "./engine_state.ts";

/* Tunables (FLOW-4). The flatness of a band is the geometric over the
 * arithmetic mean of its bins' power, summed over `frames` spectra of 8192
 * (0.47 s). The smoothed reading is 0.87 or more on white, pink and brown
 * noise and never above 0.82 in the 52 charted songs of docs/TRUTH-SET.md
 * (dense rock; their medians are 0.3 to 0.7); `noise` sits between. With 16
 * frames the gap is the same (0.92 against 0.87); with the bands averaged
 * without their amplitude it is a third of it. */
export const TONAL_TUNE =
{
	/* the lowest band edge, Hz; `bands` half octaves go up from it */
	lo_hz: 200,
	bands: 8,
	/* spectra averaged before the flatness is read */
	frames: 8,
	/* seconds the reading is smoothed over */
	tau_s: 1.5,
	/* above this the sound is noise: no chord is named and the key does
	 * not listen */
	noise: 0.85,
	/* this many blocks above it in a row say so before the smoothed
	 * reading does (music that turns to noise) */
	run: 3,
	/* Drums alone. The peaks of 200 to 2000 Hz are each some cents off a
	 * grid of 12 notes; `engine_tonal_grid` is how alike those offsets are
	 * over the last seconds (0 anywhere, 1 all the same). Notes played in
	 * tune share one offset; the skins and cymbals of a kit do not. Over
	 * 23 drum-only recordings (docs/TRUTH-SET.md) it is 0.03 in the middle
	 * and 0.10 at the 95th centile; over the 52 songs 0.29 and 0.10 at the
	 * 5th. Under `grid`, with a spectrum flatter than `grid_flat` (a song
	 * of few clear notes is under 0.3), the sound is drums: 58 % of the
	 * drum frames, 0.3 % of the songs' (4 % of the worst), none of the
	 * same 23 recordings with their band. Counted after `grid_s` seconds
	 * of peaks. */
	grid: 0.04,
	grid_flat: 0.4,
	grid_s: 4,
	/* A kit that rings near a note passes that line; it still has no bass
	 * that holds. `e.bassShare` is the share of the last `bass_s` seconds
	 * whose frame held a bass note: 0.53 on the drum recordings in the
	 * middle (a kick is one for a moment), 0.92 on the songs, 0.69 at their
	 * 5th centile. Under `bass` of it the grid has to reach `grid_wide`:
	 * together 75 % of the drum frames read as drums (56 % by `grid`
	 * alone), 0.3 % of the songs' (5 % of the worst), none of the
	 * recordings with their band */
	grid_wide: 0.1,
	bass: 0.6,
	bass_s: 6,
	/* seconds the tuning's mean is smoothed over (engine_harmony.ts) */
	grid_tau_s: 6,
	/* seconds the share of frames with notes is smoothed over; under
	 * `mostly` of them the harmony has nothing to say about the bar */
	share_s: 10,
	mostly: 0.5,
	/* under this share of them no key is named either: 14 s without
	 * notes. A break of drums or noise shorter than that keeps the key */
	key_share: 0.25,
} as const;

/* the first bin of band b of the 8192 spectrum */
function engine_tonal_edge(b: number): number
{
	return Math.round((TONAL_TUNE.lo_hz * 2 ** (b / 2) * 8192) / RATE);
}

/* the first bin and the number of bins the flatness reads */
export function engine_tonal_span(): [number, number]
{
	const k0 = engine_tonal_edge(0);

	return [k0, engine_tonal_edge(TONAL_TUNE.bands) - k0];
}

/* The flatness of the summed spectra: per band the mean log power minus the
 * log of the mean power; the bands are averaged by their share of the
 * amplitude, so an empty band says nothing. NaN in silence. */
function engine_tonal_flat(sum: Float64Array): number
{
	const k0 = engine_tonal_edge(0);
	let acc = 0, weight = 0;

	/* 1. each band's flatness (as a log) and amplitude */
	for (let b = 0; b < TONAL_TUNE.bands; b++)
	{
		const lo = engine_tonal_edge(b) - k0;
		const hi = engine_tonal_edge(b + 1) - k0;
		let lg = 0, ar = 0;

		for (let i = lo; i < hi; i++)
		{
			lg += Math.log(sum[i] + 1e-30);
			ar += sum[i];
		}
		const mean = ar / (hi - lo), w = Math.sqrt(mean);

		if (mean <= 0)
			continue;
		acc += w * (lg / (hi - lo) - Math.log(mean));
		weight += w;
	}
	/* 2. the weighted mean, back from the log */
	return weight > 0 ? Math.exp(acc / weight) : NaN;
}

/* one 8192 power spectrum `p`: every TONAL_TUNE.frames of them the flatness
 * is read and smoothed into e.tonalFlat */
export function engine_tonal_step(e: t_engine, p: Float64Array): void
{
	/* 1. add the spectrum to the block */
	const [k0, n] = engine_tonal_span(), sum = e.tonalSum;

	for (let i = 0; i < n; i++)
		sum[i] += p[k0 + i];
	if (++e.tonalN < TONAL_TUNE.frames)
		return;
	/* 2. the block's flatness joins the smoothed reading */
	const flat = engine_tonal_flat(sum);
	const dt = (TONAL_TUNE.frames * 4 * HOP) / RATE;

	const al = lib_ease(dt, TONAL_TUNE.tau_s);

	if (Number.isFinite(flat) && Number.isFinite(e.tonalFlat))
		e.tonalFlat += (flat - e.tonalFlat) * al;
	else if (Number.isFinite(flat))
		e.tonalFlat = flat;
	if (Number.isFinite(flat))
		e.tonalRun = flat > TONAL_TUNE.noise ? e.tonalRun + 1 : 0;
	sum.fill(0);
	e.tonalN = 0;
}

/* How alike the peaks' offsets from a grid of 12 notes are, 0 to 1: the
 * length of the tuning's mean, freed of its start from zero. NaN before
 * TONAL_TUNE.grid_s seconds of peaks: a mean of few frames is long by
 * chance. */
export function engine_tonal_grid(e: t_engine): number
{
	const seen_s = (e.tuneN * 4 * HOP) / RATE;

	if (seen_s < TONAL_TUNE.grid_s)
		return NaN;
	return Math.hypot(e.tuneRe, e.tuneIm)
		/ (1 - Math.exp(-seen_s / TONAL_TUNE.grid_tau_s));
}

/* most of the last seconds held notes */
export function engine_mostly_notes(e: t_engine): boolean
{
	return e.tonalShare >= TONAL_TUNE.mostly;
}

/* The first reading of the grid, once: when it says drums, what the key
 * and the track's profile gathered before it was drums too, and is
 * dropped. */
export function engine_tonal_judge(e: t_engine): void
{
	if (e.tonalJudged || Number.isNaN(engine_tonal_grid(e)))
		return;
	e.tonalJudged = true;
	if (engine_has_notes(e))
		return;
	e.chromaSlow.fill(0);
	e.chromaTrack.fill(0);
}

/* something in the sound stands out as a note, and the notes share a grid;
 * not known (false) until the first block is read */
export function engine_has_notes(e: t_engine): boolean
{
	const grid = engine_tonal_grid(e);
	const no_grid = grid < TONAL_TUNE.grid
		|| (grid < TONAL_TUNE.grid_wide && e.bassShare < TONAL_TUNE.bass);
	const drums = no_grid && e.tonalFlat > TONAL_TUNE.grid_flat;

	return e.tonalFlat <= TONAL_TUNE.noise && e.tonalRun < TONAL_TUNE.run
		&& !drums;
}
