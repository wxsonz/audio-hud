// Tests of dsp/transfer, one per behaviour of its CONTRACT.md (PROOF-2).
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FMIN, LOG_SPAN, RATE, XF_BANDS } from "../../../shared/index.ts";
import {
	transfer_create,
	transfer_push_a,
	transfer_push_b,
	transfer_update,
} from "../../../dsp/transfer/index.ts";
import type { t_transfer } from "../../../dsp/transfer/index.ts";
import { golden_encode } from "../../golden/golden.ts";
import { filtered_copy, pink } from "../../golden/signals.ts";

const near = (v: number, want: number, tol: number, what: string): void =>
	assert.ok(
		Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within ${tol} of ${want}`);

/* white noise, interleaved stereo, from a fixed seed (uniform, then rms) */
function white(seconds: number, rms: number, seed: number): Float32Array
{
	let s = seed >>> 0;
	const out = new Float32Array(Math.round(seconds * RATE) * 2);

	for (let i = 0; i < out.length; i++)
	{
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		out[i] = ((s / 4294967296) * 2 - 1) * rms * Math.sqrt(3);
	}
	return out;
}

/* B is A delayed by `delay` interleaved values, scaled by `gain` */
function delayed(a: Float32Array, delay: number, gain: number): Float32Array
{
	const b = new Float32Array(a.length);

	for (let i = delay; i < a.length; i++)
		b[i] = a[i - delay] * gain;
	return b;
}

/* A and B pushed in the same pieces, as the worker does */
function feed_pieces(
	x: t_transfer, a: Float32Array, b: Float32Array, piece: number): void
{
	for (let i = 0; i < a.length; i += piece)
	{
		transfer_push_a(x, a.subarray(i, i + piece));
		transfer_push_b(x, b.subarray(i, i + piece));
	}
}

test(
	"B1 When B is A delayed by 100 samples at -6 dB, then transfer_update " +
	"reads -6 dB, coherence above 0.9 and 2.08 ms",
	() =>
{
	const x = transfer_create();
	const a = white(6, 0.1, 1);

	feed_pieces(x, a, delayed(a, 200, 0.5), 8192); /* 100 frames = 200 values */
	const r = transfer_update(x);

	assert.ok(r, "no result");
	near(r.delayMs, (100 / RATE) * 1000, 0.03, "delay");
	let checked = 0;

	for (let i = 0; i < XF_BANDS; i++)
	{
		const f = FMIN * Math.exp((LOG_SPAN * (i + 0.5)) / XF_BANDS);

		if (f < 100 || f > 15000)
			continue;
		checked++;
		near(r.h[i], -6.02, 0.5, `H at ${f.toFixed(0)} Hz`);
		assert.ok(
			r.coh[i] > 0.9,
			`coherence at ${f.toFixed(0)} Hz: ${r.coh[i]}`);
	}
	assert.ok(checked > 0, "no band in 100 Hz..15 kHz was checked");
});

test("B2 When B has not started, then transfer_update returns null", () =>
{
	const fresh = transfer_create();

	assert.equal(transfer_update(fresh), null);
	const x = transfer_create();

	transfer_push_a(x, white(1, 0.1, 2));
	assert.equal(transfer_update(x), null);
});

test(
	"B3 When the same inputs are fed in the same pieces, then the answers " +
	"equal tests/golden/data/transfer_curve.json",
	() =>
{
	const x = transfer_create();
	const a = pink(14, 0.1, 31, true);
	const b = filtered_copy(a, 480, 0.7, 0.35);
	const every = RATE; /* interleaved values: 0.5 s */
	const updates: unknown[] = [];
	let next_read = every;

	for (let i = 0; i < a.length; i += 8192)
	{
		transfer_push_a(x, a.subarray(i, i + 8192));
		transfer_push_b(x, b.subarray(i, i + 8192));
		if (i >= next_read)
		{
			next_read += every;
			updates.push(transfer_update(x));
		}
	}
	const last = transfer_update(x);
	const want = readFileSync(
		`${import.meta.dirname}/../../golden/data/transfer_curve.json`, "utf8");

	assert.equal(golden_encode({ updates, last }), want);
});

test(
	"B4 When the rings wrap (more than 2^17 values), then the answer is " +
	"unchanged in kind: no throw, finite delay",
	() =>
{
	const x = transfer_create();
	const a = white(6, 0.1, 3);

	assert.ok(a.length > 1 << 17, "the input must wrap the rings");
	feed_pieces(x, a, delayed(a, 200, 0.5), 8192);
	const r = transfer_update(x);

	assert.ok(r, "no result after the rings wrapped");
	assert.equal(r.h.length, XF_BANDS);
	assert.ok(Number.isFinite(r.delayMs), `delay: ${r.delayMs}`);
	near(r.delayMs, (100 / RATE) * 1000, 0.03, "delay after wrap");
});

/* a +6 dB low shelf at 80 Hz (RBJ, slope 1) over interleaved stereo, and
 * its gain in dB at f */
const SHELF_A = 10 ** (6 / 40);
const SHELF_W = (2 * Math.PI * 80) / RATE;
const SHELF_K = 2 * Math.sqrt(SHELF_A) * (Math.sin(SHELF_W) / Math.SQRT2);
const SHELF_C = Math.cos(SHELF_W);
const SHELF_A0 = (SHELF_A + 1) + (SHELF_A - 1) * SHELF_C + SHELF_K;
const SHELF_B = [
	(SHELF_A * ((SHELF_A + 1) - (SHELF_A - 1) * SHELF_C + SHELF_K)) / SHELF_A0,
	(2 * SHELF_A * ((SHELF_A - 1) - (SHELF_A + 1) * SHELF_C)) / SHELF_A0,
	(SHELF_A * ((SHELF_A + 1) - (SHELF_A - 1) * SHELF_C - SHELF_K)) / SHELF_A0,
];
const SHELF_D = [
	1, (-2 * ((SHELF_A - 1) + (SHELF_A + 1) * SHELF_C)) / SHELF_A0,
	((SHELF_A + 1) + (SHELF_A - 1) * SHELF_C - SHELF_K) / SHELF_A0,
];

function shelved(a: Float32Array): Float32Array
{
	const out = new Float32Array(a.length);

	/* 1. the biquad over each channel */
	for (let ch = 0; ch < 2; ch++)
	{
		let x1 = 0, x2 = 0, y1 = 0, y2 = 0;

		for (let i = ch; i < a.length; i += 2)
		{
			const y = SHELF_B[0] * a[i] + SHELF_B[1] * x1 + SHELF_B[2] * x2
				- SHELF_D[1] * y1 - SHELF_D[2] * y2;

			x2 = x1;
			x1 = a[i];
			y2 = y1;
			y1 = y;
			out[i] = y;
		}
	}
	return out;
}

function shelf_db(f: number): number
{
	const w = (2 * Math.PI * f) / RATE;
	const mag2 = (k: number[]): number =>
		(k[0] + k[1] * Math.cos(w) + k[2] * Math.cos(2 * w)) ** 2
		+ (k[1] * Math.sin(w) + k[2] * Math.sin(2 * w)) ** 2;

	return 10 * Math.log10(mag2(SHELF_B) / mag2(SHELF_D));
}

test(
	"B5 When B is A through a +6 dB low shelf at 80 Hz, then every band " +
	"from 20 Hz up has a gain, within 0.5 dB of the shelf's",
	() =>
{
	const x = transfer_create();
	const a = pink(30, 0.1, 11);

	feed_pieces(x, a, shelved(a), 2048);
	const r = transfer_update(x);

	assert.ok(r);
	for (let i = 0; i < XF_BANDS; i++)
	{
		const f = FMIN * Math.exp((LOG_SPAN * (i + 0.5)) / XF_BANDS);

		near(r.h[i], shelf_db(f), 0.5, `band at ${f.toFixed(0)} Hz`);
	}
});
