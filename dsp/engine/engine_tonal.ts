// Whether the sound holds notes at all: how peaky the fine spectrum is inside
// half-octave bands. Noise fills a band evenly; a note stands out of it.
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

/* something in the sound stands out as a note; not known (false) until the
 * first block is read */
export function engine_has_notes(e: t_engine): boolean
{
	return e.tonalFlat <= TONAL_TUNE.noise && e.tonalRun < TONAL_TUNE.run;
}
