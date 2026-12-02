// Per-sample meters (K-weighting, true peak), 100 ms blocks, integrated
// loudness, loudness range, dynamic range.
import { BLOCK, HOP } from "../../shared/index.ts";
import
{
	lib_db, lib_ease, lib_lufs, lib_mean, lib_pdb,
} from "../../lib/index.ts";
import
{
	DR_BLOCK, DR_BLOCKS_MAX, LOUD_VALUES_MAX, RING,
} from "./engine_state.ts";
import type { t_engine } from "./engine_state.ts";
import { engine_neck_update } from "./engine_necklace.ts";
import { engine_hop } from "./engine_spectrum.ts";

/* K-weighting (BS.1770, 48 kHz) */
const KB1 = [1.53512485958697, -2.69169618940638, 1.19839281085285];
const KA1 = [-1.69065929318241, 0.73248077421585];
const KA2 = [-1.99004745483398, 0.99007225036621];

/* true peak: the BS.1770 Annex 2 example interpolator, 4 phases x 12 taps
 * (phase offsets 1/8, 3/8, 5/8, 7/8) */
const TP_H = [
	[
		0.0017089843750, 0.0109863281250, -0.0196533203125, 0.0332031250000,
		-0.0594482421875, 0.1373291015625, 0.9721679687500, -0.1022949218750,
		0.0476074218750, -0.0266113281250, 0.0148925781250, -0.0083007812500,
	],
	[
		-0.0291748046875, 0.0292968750000, -0.0517578125000, 0.0891113281250,
		-0.1665039062500, 0.4650878906250, 0.7797851562500, -0.2003173828125,
		0.1015625000000, -0.0582275390625, 0.0330810546875, -0.0189208984375,
	],
	[
		-0.0189208984375, 0.0330810546875, -0.0582275390625, 0.1015625000000,
		-0.2003173828125, 0.7797851562500, 0.4650878906250, -0.1665039062500,
		0.0891113281250, -0.0517578125000, 0.0292968750000, -0.0291748046875,
	],
	[
		-0.0083007812500, 0.0148925781250, -0.0266113281250, 0.0476074218750,
		-0.1022949218750, 0.9721679687500, 0.1373291015625, -0.0594482421875,
		0.0332031250000, -0.0196533203125, 0.0109863281250, 0.0017089843750,
	],
].map((h) => Float64Array.from(h));

/* two biquads in series on state s at offset o (0 = left, 8 = right) */
function engine_kw(s: Float64Array, x: number, o: number): number
{
	/* 1. the shelf (stage 1) */
	const y = KB1[0] * x + KB1[1] * s[o] + KB1[2] * s[o + 1]
		- KA1[0] * s[o + 2] - KA1[1] * s[o + 3];

	s[o + 1] = s[o];
	s[o] = x;
	s[o + 3] = s[o + 2];
	s[o + 2] = y;
	/* 2. the high-pass (stage 2) */
	const z = y - 2 * s[o + 4] + s[o + 5] - KA2[0] * s[o + 6]
		- KA2[1] * s[o + 7];

	s[o + 5] = s[o + 4];
	s[o + 4] = y;
	s[o + 7] = s[o + 6];
	s[o + 6] = z;
	return z;
}

/* the largest of the 4 phases of the 4x oversampled peak at history index ti */
function engine_true_peak(e: t_engine, ti: number, sample_peak: number): number
{
	/* 1. 4 phases of 12 taps over the last 12 samples of each channel */
	let tp = sample_peak;

	for (let p = 0; p < 4; p++)
	{
		const h = TP_H[p];
		let x = 0, y = 0;

		for (let k = 0; k < 12; k++)
		{
			const q = (ti - k) & 15;

			x += e.tpHL[q] * h[k];
			y += e.tpHR[q] * h[k];
		}
		/* 2. the largest absolute value wins */
		if (x < 0)
			x = -x;
		if (y < 0)
			y = -y;
		if (x > tp)
			tp = x;
		if (y > tp)
			tp = y;
	}
	return tp;
}

/* feed interleaved stereo frames; everything the engine publishes follows */
export function engine_push(e: t_engine, f: Float32Array): void
{
	const frames = f.length >> 1, g = e.gainLin, mask = RING - 1;
	const ring_l = e.ring.l, ring_r = e.ring.r;

	for (let i = 0; i < frames; i++)
	{
		/* 1. one frame, gained, into the ring */
		const l = f[2 * i] * g, r = f[2 * i + 1] * g, j = e.n & mask;

		ring_l[j] = l;
		ring_r[j] = r;
		e.n++;
		/* 2. sample peak, overs, clips, hits */
		const al = l < 0 ? -l : l, ar = r < 0 ? -r : r;
		const a = al > ar ? al : ar;

		if (a > e.blkSpk)
			e.blkSpk = a;
		if (a > 1)
			e.overs++;
		if (a >= 0.9999)
			e.clips++;
		if (a >= e.hitThresh)
			e.blkHits++;
		/* 3. true peak (4x oversampled) */
		const ti = (e.tpI = (e.tpI + 1) & 15);

		e.tpHL[ti] = l;
		e.tpHR[ti] = r;
		const tp = engine_true_peak(e, ti, a);

		if (tp > e.blkTp)
			e.blkTp = tp;
		/* 4. K-weighted loudness and correlation */
		const kl = engine_kw(e.kst, l, 0), kr = engine_kw(e.kst, r, 8);

		e.blkSum += kl * kl + kr * kr;
		e.blkSq += (l * l + r * r) / 2;
		e.cLR += l * r;
		e.cLL += l * l;
		e.cRR += r * r;
		/* 5. DR (TT meter) blocks */
		e.drSL += l * l;
		e.drSR += r * r;
		if (al > e.drPL)
			e.drPL = al;
		if (ar > e.drPR)
			e.drPR = ar;
		if (++e.drN === DR_BLOCK)
			engine_dr_block(e);
		/* 6. the hop, then the 100 ms block */
		if (e.spectral && ++e.sinceHop === HOP)
		{
			e.sinceHop = 0;
			engine_hop(e);
		}
		if (++e.blkN === BLOCK)
			engine_block(e);
	}
}

/* moving the ring of 30 blocks, the hit threshold, the lane point, and the
 * slow readings every 5 blocks */
function engine_block(e: t_engine): void
{
	/* 1. the block's K-weighted energy joins the last 30 */
	const energy = e.blkSum / e.blkN, sub = e.sub;

	sub.push(energy);
	if (sub.length > 30)
		sub.shift();
	/* 2. the per-block peak rings */
	const bi = e.blocks++ % 30;

	e.tpBlocks[bi] = e.blkTp;
	e.spkBlocks[bi] = e.blkSpk;
	e.sqBlocks[bi] = e.blkSq / e.blkN;
	e.hitBlocks[e.blocks % 10] = e.blkHits;
	let mx = 0;

	for (let i = 0; i < 30; i++)
	{
		if (e.spkBlocks[i] > mx)
			mx = e.spkBlocks[i];
	}
	/* within 0.5 dB of the last 3 s peak */
	e.hitThresh = mx > 0.003 ? mx * 0.944 : Infinity;
	if (e.blkTp > e.tpMax)
		e.tpMax = e.blkTp;
	if (e.blkSpk > e.spkMax)
		e.spkMax = e.blkSpk;
	/* 3. stereo correlation */
	const cd = Math.sqrt(e.cLL * e.cRR);

	if (cd > 1e-9)
		e.corr += (e.cLR / cd - e.corr) * lib_ease(0.1, 0.3);
	/* 4. momentary (400 ms) and short-term (3 s) loudness */
	engine_block_loudness(e);
	/* 5. the lane point and the slow readings */
	const ln = e.laneN || 1;

	e.lanes.push({
		m: e.M,
		s: e.S,
		p: lib_db(e.blkTp),
		lo: lib_pdb(e.laneLo / ln),
		mid: lib_pdb(e.laneMid / ln),
		hi: lib_pdb(e.laneHi / ln),
	});
	if (e.lanes.length > 600)
		e.lanes.splice(0, e.lanes.length - 600);
	if (e.spectral)
		engine_neck_update(e);
	if (e.blocks % 5 === 0)
	{
		e.lraCache = engine_loudness_range(e);
		e.drCache = engine_dynamic_range(e);
	}
	/* 6. the next block starts empty */
	e.laneLo = 0;
	e.laneMid = 0;
	e.laneHi = 0;
	e.laneN = 0;
	e.blkSum = 0;
	e.blkN = 0;
	e.blkTp = 0;
	e.blkSpk = 0;
	e.blkSq = 0;
	e.blkHits = 0;
	e.cLR = 0;
	e.cLL = 0;
	e.cRR = 0;
}

/* M from the last 4 blocks, S from the last 30; both gate into I and LRA */
function engine_block_loudness(e: t_engine): void
{
	/* 1. momentary: the last 4 blocks, gated into I */
	const sub = e.sub;

	if (sub.length >= 4)
	{
		const n = sub.length;
		const m4 = (sub[n - 1] + sub[n - 2] + sub[n - 3] + sub[n - 4]) / 4;

		e.M = lib_lufs(m4);
		if (e.M > -70)
		{
			e.gated.push(m4);
			if (e.gated.length > LOUD_VALUES_MAX)
				e.gated.shift();
			e.I = engine_integrated(e);
		}
		if (e.M > e.Mmax)
			e.Mmax = e.M;
	}
	else
		e.M = -Infinity;
	/* 2. short-term: all 30 blocks, gated into LRA */
	if (sub.length === 30)
	{
		const s30 = lib_mean(sub);

		e.S = lib_lufs(s30);
		if (e.S > -70)
		{
			e.shortTerm.push(s30);
			if (e.shortTerm.length > LOUD_VALUES_MAX)
				e.shortTerm.shift();
		}
		if (e.S > e.Smax)
			e.Smax = e.S;
	}
	else
		e.S = -Infinity;
}

/* close one 3 s block of the DR meter */
function engine_dr_block(e: t_engine): void
{
	/* 1. keep the block unless it is silent; the last hour at most */
	if (e.drSL + e.drSR > DR_BLOCK * 2e-8)
	{
		e.drRmsL.push(Math.sqrt((2 * e.drSL) / DR_BLOCK));
		e.drRmsR.push(Math.sqrt((2 * e.drSR) / DR_BLOCK));
		e.drPkL.push(e.drPL);
		e.drPkR.push(e.drPR);
		if (e.drRmsL.length > DR_BLOCKS_MAX)
		{
			e.drRmsL.shift();
			e.drRmsR.shift();
			e.drPkL.shift();
			e.drPkR.shift();
		}
	}
	/* 2. the next block starts empty */
	e.drSL = 0;
	e.drSR = 0;
	e.drPL = 0;
	e.drPR = 0;
	e.drN = 0;
}

/* gated integrated loudness: blocks above -70 LUFS, then above the mean
 * minus 10 LU */
function engine_integrated(e: t_engine): number
{
	/* 1. the relative gate */
	const g = e.gated;

	if (!g.length)
		return -Infinity;
	const rel = lib_lufs(lib_mean(g)) - 10;
	/* 2. mean of the blocks above it */
	let s = 0, c = 0;

	for (const energy of g)
	{
		if (lib_lufs(energy) > rel)
		{
			s += energy;
			c++;
		}
	}
	return c ? lib_lufs(s / c) : -Infinity;
}

/* EBU Tech 3342: 10th..95th percentile of gated short-term loudness
 * -> [LRA, low edge, high edge] */
export function engine_loudness_range(e: t_engine): [number, number, number]
{
	const st = e.shortTerm;

	if (st.length < 20)
		return [NaN, NaN, NaN];
	const rel = lib_lufs(lib_mean(st)) - 20;
	const v = st.map(lib_lufs).filter((x) => x > rel).sort((a, b) => a - b);

	if (v.length < 10)
		return [NaN, NaN, NaN];
	const lo = v[Math.floor(0.1 * (v.length - 1))];
	const hi = v[Math.floor(0.95 * (v.length - 1))];

	return [hi - lo, lo, hi];
}

/* DR of one channel: 2nd-highest 3 s block peak over the RMS of the loudest
 * 20% of blocks */
function engine_dr_channel(rms: number[], pk: number[]): number
{
	if (rms.length < 2)
		return NaN;
	const r = [...rms].sort((a, b) => b - a);
	const n = Math.max(1, Math.round(r.length * 0.2));
	let s = 0;

	for (let i = 0; i < n; i++)
		s += r[i] * r[i];
	const p = [...pk].sort((a, b) => b - a)[1];

	return lib_db(p) - lib_db(Math.sqrt(s / n));
}

/* TT DR meter: the mean of both channels */
export function engine_dynamic_range(e: t_engine): number
{
	const a = engine_dr_channel(e.drRmsL, e.drPkL);
	const b = engine_dr_channel(e.drRmsR, e.drPkR);

	return Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : NaN;
}
