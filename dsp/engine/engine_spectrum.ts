// Per hop: the three FFT tiers, the spectrogram column, the radar, and the
// spectral, stereo and balance features.
import { HOP, OLEN, ORATE, RADAR_BANDS, RADAR_FLOOR, RATE, ROWS }
	from "../../shared/index.ts";
import { lib_ease, lib_pdb } from "../../lib/index.ts";
import { fft_analyse, fft_row_freq } from "../fft/index.ts";
import type { t_fft } from "../fft/index.ts";
import { engine_pitch, engine_slow_tick, engine_chord_step }
	from "./engine_harmony.ts";
import { engine_onset_frame } from "./engine_rhythm.ts";
import { RING } from "./engine_state.ts";
import type { t_engine } from "./engine_state.ts";

/* below this peak a hop counts as digital silence */
const SILENT_PEAK = 3e-5;
/* hops until the longest window (8192 frames) holds only the sound that
 * started the long-term spectrum */
const LT_FILL = 16;

/* The sum of the weighted bins of each row of tier t. */
function engine_tier_rows(e: t_engine, t: number, fft: t_fft): void
{
	/* 1. each row sums its weighted bins of the four power arrays */
	const map = e.maps[t], out = e.tr[t];
	const p_l = fft.pL, p_r = fft.pR, p_m = fft.pM, p_s = fft.pS;

	for (let r = e.rLo[t]; r <= e.rHi[t]; r++)
	{
		let L = 0, R = 0, M = 0, S = 0;
		const s = map.start[r], end = s + map.len[r];

		for (let i = s; i < end; i++)
		{
			const k = map.idx[i], w = map.wt[i];

			L += p_l[k] * w;
			R += p_r[k] * w;
			M += p_m[k] * w;
			S += p_s[k] * w;
		}
		const q = r * 4;

		out[q] = L;
		out[q + 1] = R;
		out[q + 2] = M;
		out[q + 3] = S;
	}
}

/* the 72 radar bands: direction and level, smoothed */
function engine_radar_update(e: t_engine): void
{
	/* 1. per band: direction and level from the summed rows */
	const dt = HOP / RATE, a = lib_ease(dt, 0.05), norm = ROWS / RADAR_BANDS;

	for (let b = 0; b < RADAR_BANDS; b++)
	{
		const s = norm / e.bandRows[b];
		const L = e.bL[b] * s, R = e.bR[b] * s;
		const M = e.bM[b] * s, S = e.bS[b] * s;
		/* balance: -1 left ... +1 right */
		const x = (R - L) / (R + L + 1e-20);
		/* phase: +1 in phase (front) ... -1 out of phase (back) */
		const y = (M - S) / (M + S + 1e-20);
		const lev = lib_pdb((L + R) / 2);
		/* a band waking from silence snaps to its direction */
		const k = e.radarLev[b] < RADAR_FLOOR ? 1 : a;

		e.radarX[b] += (x - e.radarX[b]) * k;
		e.radarY[b] += (y - e.radarY[b]) * k;
		e.radarLev[b] = Math.max(lev, e.radarLev[b] - 30 * dt);
	}
}

/* the middle value: of an even count, the mean of the two in the middle */
function engine_median(a: number[]): number
{
	const s = [...a].sort((x, y) => x - y), h = s.length >> 1;

	return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/* make room for one column: nobody drained, so drop the oldest half */
function engine_column_room(e: t_engine): void
{
	if (e.colN === e.colCap)
	{
		const keep = e.colCap >> 1, off = (e.colCap - keep) * ROWS;

		e.colDb.copyWithin(0, off);
		e.colDx.copyWithin(0, off);
		e.colDy.copyWithin(0, off);
		e.colN = keep;
		e.colFirstHop += e.colCap - keep;
	}
	if (e.colN === 0)
		e.colFirstHop = e.hops - 1;
}

/* each row's L, R, M, S: the three tiers by their weights */
function engine_mix(e: t_engine, t: Float64Array[], out: Float64Array[]): void
{
	const tw = e.tierW, [t0, t1, t2] = t, [o_l, o_r, o_m, o_s] = out;

	for (let r = 0; r < ROWS; r++)
	{
		const w0 = tw[r], w1 = tw[ROWS + r], w2 = tw[2 * ROWS + r], q = r * 4;

		o_l[r] = w0 * t0[q] + w1 * t1[q] + w2 * t2[q];
		o_r[r] = w0 * t0[q + 1] + w1 * t1[q + 1] + w2 * t2[q + 1];
		o_m[r] = w0 * t0[q + 2] + w1 * t1[q + 2] + w2 * t2[q + 2];
		o_s[r] = w0 * t0[q + 3] + w1 * t1[q + 3] + w2 * t2[q + 3];
	}
}

/* keep this hop's rows of each tier; trOld is each tier ALIGN_HOPS ago */
function engine_tier_keep(e: t_engine): void
{
	for (let t = 0; t < 3; t++)
	{
		const past = e.trPast[t], len = past.length;

		past[e.hops % len].set(e.tr[t]);
		e.trOld[t] = past[(e.hops + 1) % len];
	}
}

/* one column of the spectrogram from the rows' L, R, M, S */
function engine_column_put(e: t_engine, rows: Float64Array[]): void
{
	/* 1. where the column goes */
	const [row_l, row_r, row_m, row_s] = rows;

	engine_column_room(e);
	const o = e.colN++ * ROWS;

	/* 2. each row: level, and direction as two signed bytes */
	for (let r = 0; r < ROWS; r++)
	{
		const L = row_l[r], R = row_r[r], M = row_m[r], S = row_s[r];
		const d = lib_pdb((L + R) / 2);

		e.lastCol[r] = d;
		e.colDb[o + r] = d;
		e.colDx[o + r] = Math.round(((R - L) / (R + L + 1e-20)) * 127);
		e.colDy[o + r] = Math.round(((M - S) / (M + S + 1e-20)) * 127);
	}
}

/* combine the tiers into one column and the radar bands */
function engine_column(e: t_engine): void
{
	/* 1. the rows now, and the column: of the tiers at one moment when
	 * they are aligned */
	let lo = 0, mid = 0, hi = 0;

	engine_mix(e, e.tr, e.rows);
	if (e.align)
		engine_mix(e, e.trOld, e.shown);
	engine_column_put(e, e.align ? e.shown : e.rows);
	e.bL.fill(0);
	e.bR.fill(0);
	e.bM.fill(0);
	e.bS.fill(0);
	/* 2. lane power below 250 Hz, up to 4 kHz, above; radar sums */
	for (let r = 0; r < ROWS; r++)
	{
		const p = (e.rowL[r] + e.rowR[r]) / 2, f = fft_row_freq(r);

		if (f < 250)
			lo += p;
		else if (f < 4000)
			mid += p;
		else
			hi += p;
		const b = e.bandOf[r];

		e.bL[b] += e.rowL[r];
		e.bR[b] += e.rowR[r];
		e.bM[b] += e.rowM[r];
		e.bS[b] += e.rowS[r];
	}
	e.laneLo += lo;
	e.laneMid += mid;
	e.laneHi += hi;
	e.laneN++;
	engine_radar_update(e);
}

/* an empty column, as long as the audio stays silent */
function engine_silent_hop(e: t_engine): void
{
	/* 1. one empty column (the quirk of the old code is kept: when full,
	 * the count falls to half without moving the data) */
	if (e.colN === e.colCap)
		e.colN = e.colCap >> 1;
	if (e.colN === 0)
		e.colFirstHop = e.hops - 1;
	const o = e.colN++ * ROWS;

	e.colDb.fill(-300, o, o + ROWS);
	e.colDx.fill(0, o, o + ROWS);
	e.colDy.fill(0, o, o + ROWS);
	e.lastCol.fill(-300);
	e.bL.fill(0);
	e.bR.fill(0);
	e.bM.fill(0);
	e.bS.fill(0);
	engine_radar_update(e);
	/* 2. a zero onset keeps the onset function on the audio clock */
	e.level = -120;
	e.prevLogOk = false;
	e.onset[e.oCount++ % OLEN] = 0;
	e.odfOut.push(0);
	if (e.odfOut.length > 1000)
		e.odfOut.splice(0, e.odfOut.length - 1000);
	engine_slow_tick(e);
}

/* peak of the last HOP frames of the ring */
function engine_hop_peak(e: t_engine): number
{
	const end = e.n, mask = RING - 1;
	let pk = 0;

	for (let i = end - HOP; i < end; i++)
	{
		const j = i & mask;
		const a = Math.max(Math.abs(e.ring.l[j]), Math.abs(e.ring.r[j]));

		if (a > pk)
			pk = a;
	}
	return pk;
}

/* one 512-frame hop: spectra, column, radar, onset, features */
export function engine_hop(e: t_engine): void
{
	/* 1. silence gate: after 1 s of digital silence (paused player) skip
	 * the FFTs; columns read as empty */
	const end = e.n, mask = RING - 1, [f8, f2, f5] = e.ffts;

	e.hops++;
	const pk = engine_hop_peak(e);

	e.silentHops = pk < SILENT_PEAK ? e.silentHops + 1 : 0;
	if (e.silentHops > ORATE)
	{
		engine_silent_hop(e);
		return;
	}
	/* 2. the three tiers; the 8192 one (171 ms window) every 4th hop */
	const do8 = !e.got8192 || (e.hops & 3) === 0;

	if (do8)
	{
		fft_analyse(f8, e.ring, end, mask);
		engine_tier_rows(e, 0, f8);
		e.got8192 = true;
	}
	fft_analyse(f2, e.ring, end, mask);
	engine_tier_rows(e, 1, f2);
	fft_analyse(f5, e.ring, end, mask);
	engine_tier_rows(e, 2, f5);
	engine_tier_keep(e);
	/* 3. column and radar */
	engine_column(e);
	/* 4. level from the 2048 spectrum; silence keeps the last readings */
	let sp = 0;
	const p_sum2 = f2.pSum;

	for (let k = 1; k <= f2.half; k++)
		sp += p_sum2[k];
	e.level = lib_pdb(sp);
	/* 5. onset function (its slow tick comes after it), then features */
	engine_onset_frame(e, f2, sp);
	engine_slow_tick(e);
	if (e.level < -70)
		return;
	e.heard = true;
	engine_features(e, f2, do8 ? f8 : null);
}

/* centroid, flatness, rolloff, stereo totals and width, balance against
 * pink, long-term spectrum; then chroma and chords */
function engine_features(e: t_engine, f2: t_fft, f8: t_fft | null): void
{
	/* 1. smoothing factors */
	const dt = HOP / RATE;
	const a = lib_ease(dt, 0.3), slow = lib_ease(dt, e.balTau);
	const af = lib_ease(dt, e.featTau);
	const df2 = RATE / f2.n;

	/* 2. centroid, flatness, rolloff of the smoothed 2048 spectrum: a loud
	 * hop weighs more than a quiet one, as it does in the sound */
	const fp = e.featP;
	let sp = 0, sfp = 0, s_log = 0, s_lin = 0, n_log = 0;

	for (let k = 1; k <= f2.half; k++)
	{
		fp[k] += (f2.pSum[k] - fp[k]) * af;
		const p = fp[k], f = k * df2;

		sp += p;
		sfp += p * f;
		if (f >= 100 && f <= 16000)
		{
			s_log += Math.log(p + 1e-20);
			s_lin += p;
			n_log++;
		}
	}
	let acc = 0, roll = f2.half * df2;

	for (let k = 1; k <= f2.half; k++)
	{
		acc += fp[k];
		if (acc >= 0.95 * sp)
		{
			roll = k * df2;
			break;
		}
	}
	e.centroid = sfp / sp;
	e.flatness = Math.exp(s_log / n_log) / (s_lin / n_log + 1e-30);
	e.rolloff = roll;
	/* 3. stereo totals and per-band width, from the rows */
	engine_features_stereo(e, a, lib_ease(dt, 1));
	/* 4. tonal balance vs pink (rows are pink-flat, so a band's mean row
	 * power is its level per octave), against the median band: an empty
	 * band (no sub, a low-passed top) then moves only its own bar */
	e.balRows.forEach((rows, b) =>
	{
		let s = 0;

		for (const r of rows)
			s += (e.rowL[r] + e.rowR[r]) / 2;
		e.balP[b] += (s / rows.length - e.balP[b]) * slow;
	});
	const bal_db = Array.from(e.balP, (p) => lib_pdb(p));
	const ref = engine_median(bal_db);

	e.balDev = bal_db.map((v) => v - ref);
	/* 5. long-term spectrum (cutoff, slope). It starts as the plain mean of
	 * what it has seen, once the longest window (LT_FILL hops) is full of
	 * the sound: started from the first hop it held a window that was mostly
	 * the silence before, and the 4 s average took 10 s to forget it (pink
	 * noise read 0.08 dB per octave too bright at 11 s) */
	const seen = ++e.ltN - LT_FILL;
	const al = seen < 1 ? 1 : Math.max(lib_ease(dt, e.ltTau), 1 / seen);

	for (let r = 0; r < ROWS; r++)
		e.lt[r] += ((e.rowL[r] + e.rowR[r]) / 2 - e.lt[r]) * al;
	e.ltInit = true;
	/* 6. pitch from the 8192 spectrum; a chord every 8th hop */
	if (f8)
		engine_pitch(e, f8);
	if (e.hops % 8 === 0)
		engine_chord_step(e);
}

/* smoothed L, R, M, S totals and the side share of each width band */
function engine_features_stereo(e: t_engine, a: number, aw: number): void
{
	/* 1. totals of all rows, smoothed */
	let L = 0, R = 0, M = 0, S = 0;

	for (let r = 0; r < ROWS; r++)
	{
		L += e.rowL[r];
		R += e.rowR[r];
		M += e.rowM[r];
		S += e.rowS[r];
	}
	e.totL += (L - e.totL) * a;
	e.totR += (R - e.totR) * a;
	e.totM += (M - e.totM) * a;
	e.totS += (S - e.totS) * a;
	/* 2. side share of each width band: the ratio of the smoothed powers, so
	 * a loud hop weighs more than a quiet one */
	e.widthRows.forEach((rows, i) =>
	{
		let m = 0, s = 0;

		for (const r of rows)
		{
			m += e.rowM[r];
			s += e.rowS[r];
		}
		e.widthM[i] += (m - e.widthM[i]) * aw;
		e.widthS[i] += (s - e.widthS[i]) * aw;
		if (e.widthM[i] + e.widthS[i] > 1e-12)
			e.widthB[i] = e.widthS[i] / (e.widthM[i] + e.widthS[i]);
	});
	e.lowSide = e.widthB[0];
}
