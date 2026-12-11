// Stereo values against an outside reference: signals whose L/R relation is
// set in code (identical, inverted, independent, panned, mono below a
// frequency and wide above), so side share, correlation, balance and mono
// loss follow from the definitions in shared/FIELDS.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_radar, engine_snapshot,
	engine_take_cols,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import { RADAR_FLOOR } from "../../../shared/index.ts";
import { feed, sine } from "../../support/signals.ts";
import
{
	noise_shaped, noise_stereo, noise_white,
} from "../../support/noise.ts";

const SECONDS = 4;
const N = SECONDS * 48000;
/* the pan of the panned cases: R = G * L */
const G = 0.5;

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(4)} not within +-${tol} of ${want.toFixed(4)}`);
}

/* a spectral engine (no gain) that has heard `sig` */
function run(sig: Float32Array): t_engine
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return e;
}

test(
	"Identical L and R: correlation +1, side share 0, no mono loss, " +
	"balance 0",
	() =>
{
	/* M = (L + R) / 2 = L and S = 0 in every bin; the 0.3 s averages
	 * started at 0 are within 1e-5 of their end after 4 s */
	const w = noise_white(N, 0.1, 1);
	const s = engine_snapshot(run(noise_stereo(w, w)));

	near(s.corr, 1, 0.001, "corr");
	near(s.side, 0, 0.001, "side");
	near(s.monoLoss, 0, 0.01, "mono loss");
	near(s.lr, 0, 0.01, "L/R balance");
});

test(
	"L = -R: correlation -1, side share 1, everything lost in mono",
	() =>
{
	/* M = 0 in every bin: the mono sum is silence, a loss without bound */
	const w = noise_white(N, 0.1, 1);
	const s = engine_snapshot(run(noise_stereo(w, w.map((v) => -v))));

	near(s.corr, -1, 0.001, "corr");
	near(s.side, 1, 0.001, "side");
	assert.ok(s.monoLoss > 60, `mono loss ${s.monoLoss.toFixed(1)} dB`);
	near(s.lr, 0, 0.01, "L/R balance");
});

test(
	"Independent noise in L and R: correlation 0, side share 1/2, mono " +
	"loss 3.01 dB",
	() =>
{
	/* For independent L, R of equal power P: |M|^2 = |S|^2 = P / 2 in
	 * expectation, so side = 1/2; the mono sum keeps P / 2 of the mean
	 * channel power P: 10 log10 2 = 3.0103 dB. Tolerances are 5 sigma of
	 * the estimators: corr is a 0.3 s average of 100 ms block correlations
	 * (each sigma 1/sqrt(4800) = 0.0144, averaged: 0.0059); side, mono loss
	 * and balance come from 0.3 s averages of row powers, mostly 175 bins of
	 * the 512 transform over 56 independent hops (sigma of a power 1.4 %:
	 * side 0.005, mono loss 0.05 dB, balance 0.09 dB). */
	const sig = noise_stereo(noise_white(N, 0.1, 1), noise_white(N, 0.1, 2));
	const s = engine_snapshot(run(sig));

	near(s.corr, 0, 0.03, "corr");
	near(s.side, 0.5, 0.025, "side");
	near(s.monoLoss, 10 * Math.log10(2), 0.3, "mono loss");
	near(s.lr, 0, 0.45, "L/R balance");
});

test(
	"A pan R = 0.5 L reads the balance, side share and mono loss of that " +
	"gain",
	() =>
{
	/* R = g L in every bin: lr = 20 log10 g = -6.02 dB; side = (1 - g)^2 /
	 * ((1 + g)^2 + (1 - g)^2) = 0.1; mono loss = 10 log10((1 + g^2) / 2) -
	 * 20 log10((1 + g) / 2) = 0.458 dB; corr = +1. The ratios are exact in
	 * every bin, so the noise adds no estimator error. */
	const w = noise_white(N, 0.1, 1);
	const s = engine_snapshot(run(noise_stereo(w, w.map((v) => v * G))));
	const loss = 10 * Math.log10((1 + G * G) / 2)
		- 20 * Math.log10((1 + G) / 2);

	near(s.lr, 20 * Math.log10(G), 0.01, "L/R balance");
	near(s.side, (1 - G) ** 2 / ((1 + G) ** 2 + (1 - G) ** 2), 0.001, "side");
	near(s.monoLoss, loss, 0.01, "mono loss");
	near(s.corr, 1, 0.001, "corr");
});

test(
	"Mono below 400 Hz and wide above 600 Hz: the width bands read 0, 0, " +
	"1/2, 1/2 and the side share below 120 Hz 0",
	() =>
{
	/* 1. one mono noise for 20-400 Hz, two independent noises for 600 Hz -
	 * 20 kHz (1/sqrt(f) amplitude: pink). The 200 Hz gap is 8.5 bins of the
	 * 2048 transform, past which Hann leakage is under -60 dB: the bands
	 * (WIDTH_BANDS: <120, 120-500, 500-4k, >4k) each hear one kind only. */
	const n = 1 << 18;
	const pink = (lo: number, hi: number) => (f: number): number =>
		(f >= lo && f <= hi ? 1 / Math.sqrt(f) : 0);
	const mono = noise_shaped(n, pink(20, 400), 0.05, 3);
	const wide_l = noise_shaped(n, pink(600, 20000), 0.05, 4);
	const wide_r = noise_shaped(n, pink(600, 20000), 0.05, 5);
	const sig = noise_stereo(
		mono.map((v, i) => v + wide_l[i]), mono.map((v, i) => v + wide_r[i]));
	const s = engine_snapshot(run(sig));

	/* 2. independent parts share 1/2; 1 s averages over 100 independent
	 * frames of 100 or more bins: sigma 0.005, 5 sigma 0.025 */
	near(s.widthBands[0], 0, 0.01, "side share < 120 Hz");
	near(s.widthBands[1], 0, 0.01, "side share 120-500 Hz");
	near(s.widthBands[2], 0.5, 0.025, "side share 500 Hz-4 kHz");
	near(s.widthBands[3], 0.5, 0.025, "side share > 4 kHz");
	near(s.lowSide, 0, 0.01, "lowSide");
});

test(
	"Radar and column directions of a panned sine: x = (R - L)/(R + L) and " +
	"y = (M - S)/(M + S) of the pan",
	() =>
{
	/* 1. R = g L: x = (g^2 - 1)/(g^2 + 1) = -0.6, y = 2g / (1 + g^2) = 0.8
	 * in every band that hears it, leakage included (the ratio holds in
	 * every bin) */
	const e = run(sine(1000, -20, 2, { right: G }));
	const x = (G * G - 1) / (G * G + 1), y = (2 * G) / (1 + G * G);
	const radar = engine_radar(e);
	let bands = 0;

	for (let b = 0; b < radar.x.length; b++)
	{
		if (radar.lev[b] <= RADAR_FLOOR)
			continue;
		bands++;
		near(radar.x[b], x, 0.005, `radar x, band ${b}`);
		near(radar.y[b], y, 0.005, `radar y, band ${b}`);
	}
	assert.ok(bands > 0, "no radar band heard the sine");
	/* 2. the last column: dx, dy are the same ratios times 127, rounded */
	const cols = engine_take_cols(e);

	assert.ok(cols);
	const rows = cols.db.length / cols.n, o = (cols.n - 1) * rows;
	let heard = 0;

	for (let r = 0; r < rows; r++)
	{
		if (cols.db[o + r] < -100)
			continue;
		heard++;
		near(cols.dx[o + r], x * 127, 1, `column dx, row ${r}`);
		near(cols.dy[o + r], y * 127, 1, `column dy, row ${r}`);
	}
	assert.ok(heard > 0, "no row heard the sine");
});
