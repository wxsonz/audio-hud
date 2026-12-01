// Moved from test/spectrum.test.ts: calibration of the multi-resolution rows,
// features and stereo. (The transfer curve test went with dsp/transfer.)
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import { fft_row_freq, fft_row_of_freq } from "../../../dsp/fft/index.ts";
import { ROWS } from "../../../shared/index.ts";
import { lib_pdb } from "../../../lib/index.ts";
import { feed, pink, sine } from "../../support/signals.ts";

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want}`);
}

/* a spectral engine that has heard `sig` */
function run(sig: Float32Array): t_engine
{
	const e = engine_create({});

	feed((p) => engine_push(e, p), sig);
	return e;
}

test("rows conserve power: a -20 dBFS sine sums to -20 dB at its row", () =>
{
	for (const f of [60, 440, 1000, 5000])
	{
		const e = run(sine(f, -20, 2));
		let p = 0, best = 0;

		for (let r = 0; r < ROWS; r++)
		{
			p += 10 ** (e.lastCol[r] / 10);
			if (e.lastCol[r] > e.lastCol[best])
				best = r;
		}
		near(lib_pdb(p), -20, 0.6, `total power for ${f} Hz`);
		near(best, fft_row_of_freq(f), 1.5, `peak row for ${f} Hz`);
	}
});

test("pink noise is flat across rows, including the tier seams", () =>
{
	/* 1. the mean level of each octave from 40 Hz to 12 kHz */
	const e = run(pink(20, 0.1));
	const lt = Array.from(e.lt, (p) => lib_pdb(p));
	const oct: number[] = [];

	for (let f = 40; f <= 12000; f *= 2)
	{
		const rows = [...Array(ROWS).keys()].filter(
			(r) => fft_row_freq(r) >= f && fft_row_freq(r) < f * 2);

		oct.push(rows.reduce((s, r) => s + lt[r], 0) / rows.length);
	}
	const m = oct.reduce((a, b) => a + b) / oct.length;

	for (const [i, v] of oct.entries())
		near(v, m, 1.5, `octave ${40 * 2 ** i} Hz vs mean`);
	/* 2. the seams at 250 Hz and 3 kHz */
	for (const seam of [250, 3000])
	{
		const r = Math.round(fft_row_of_freq(seam));

		near(lt[r + 4] - lt[r - 4], 0, 1.5, `seam ${seam} Hz`);
	}
	/* 3. slope, balance and cutoff */
	const s = engine_snapshot(e);

	near(s.slope, -3, 0.5, "slope (pink = -3 dB/oct per Hz)");
	for (const [i, d] of s.bal.entries())
		near(d, 0, 1.5, `balance band ${i}`);
	assert.ok(s.cutoff > 18000, `full-band pink cutoff ${s.cutoff}`);
});

test("centroid of a sine", () =>
{
	near(engine_snapshot(run(sine(1000, -20, 4))).centroid, 1000, 30,
		"centroid");
});

test("stereo: in phase, anti-phase, and level offset", () =>
{
	const a = engine_snapshot(run(pink(4, 0.1)));

	near(a.side, 0, 0.01, "in-phase side");
	near(a.corr, 1, 0.01, "in-phase corr");
	near(a.monoLoss, 0, 0.1, "mono loss");
	const b = engine_snapshot(run(sine(500, -20, 4, { right: -1 })));

	near(b.side, 1, 0.01, "anti-phase side");
	near(b.corr, -1, 0.01, "anti-phase corr");
	const c = engine_snapshot(run(sine(500, -20, 4, { right: 0.5 })));

	near(c.lr, -6.02, 0.1, "L/R");
});
