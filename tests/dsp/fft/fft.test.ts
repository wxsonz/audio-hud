// Tests of dsp/fft, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	fft_analyse,
	fft_create,
	fft_inverse,
	fft_row_edge,
	fft_row_freq,
	fft_row_map_create,
	fft_rows_in,
	fft_transform,
} from "../../../dsp/fft/index.ts";
import { RATE } from "../../../shared/index.ts";
import { golden_read } from "../../golden/golden.ts";

/* the old rowFreq values, pinned by the fft golden */
function pinned_row_freq(): number[]
{
	const got = golden_read("fft_rows") as { row_freq: number[] };

	return got.row_freq;
}

test(
	"B1 When the input is a full-scale sine on a bin centre, then " +
	"pSum summed over the main lobe is 1 (0 dB)",
	() =>
{
	const n = 1024, k = 100;
	const f = fft_create(n);
	const ring = { l: new Float32Array(n), r: new Float32Array(n) };

	/* 1. the same sine of amplitude 1 in both channels */
	for (let i = 0; i < n; i++)
	{
		const v = Math.sin((2 * Math.PI * k * i) / n);

		ring.l[i] = v;
		ring.r[i] = v;
	}
	/* 2. the Hann main lobe of a bin-centred sine is three bins */
	fft_analyse(f, ring, n, n - 1);
	const lobe = f.pSum[k - 1] + f.pSum[k] + f.pSum[k + 1];

	assert.ok(Math.abs(lobe - 1) < 1e-6, `lobe sum ${lobe}`);
});

test(
	"B2 When rows are built for a size, then row_map.start and " +
	"len cover every row, and a row narrower than a bin " +
	"interpolates two bins",
	() =>
{
	const n = 1024;
	const map = fft_row_map_create(n);
	const df = RATE / n;
	let next = 0;

	/* 1. the rows follow each other with no gap and none is empty */
	for (let r = 0; r < map.len.length; r++)
	{
		assert.equal(map.start[r], next, `row ${r} start`);
		assert.ok(map.len[r] >= 1, `row ${r} is empty`);
		next += map.len[r];
	}
	assert.equal(next, map.idx.length);
	assert.equal(map.wt.length, map.idx.length);
	/* 2. every row narrower than a bin takes two adjacent bins */
	for (let r = 0; r < map.len.length; r++)
	{
		const width = (fft_row_edge(r + 1) - fft_row_edge(r)) / df;

		if (width >= 1)
			continue;
		assert.equal(map.len[r], 2, `row ${r} narrower than a bin`);
		assert.equal(map.idx[map.start[r] + 1], map.idx[map.start[r]] + 1);
	}
});

test(
	"B3 When fft_row_freq is called for row r, then it equals the " +
	"old rowFreq(r) for all 256 rows",
	() =>
{
	const want = pinned_row_freq();

	assert.equal(want.length, 256);
	for (let r = 0; r < want.length; r++)
		assert.equal(fft_row_freq(r), want[r], `row ${r}`);
});

test(
	"B4 When a forward transform is followed by fft_inverse, then " +
	"the input comes back within 1e-9",
	() =>
{
	const n = 256;
	const f = fft_create(n);
	const re = new Float64Array(n), im = new Float64Array(n);

	/* 1. a fixed, non-trivial input */
	for (let i = 0; i < n; i++)
	{
		re[i] = Math.sin(i * 0.37) + (i % 7) / 7;
		im[i] = Math.cos(i * 0.11) - (i % 5) / 5;
	}
	const want_re = Float64Array.from(re), want_im = Float64Array.from(im);

	/* 2. forward, then inverse, on the buffers of f */
	f.re.set(re);
	f.im.set(im);
	fft_transform(f);
	fft_inverse(f, f.re, f.im);
	let worst = 0;

	for (let i = 0; i < n; i++)
	{
		worst = Math.max(worst, Math.abs(f.re[i] - want_re[i]));
		worst = Math.max(worst, Math.abs(f.im[i] - want_im[i]));
	}
	assert.ok(worst < 1e-9, `worst difference ${worst}`);
});

test(
	"B5 When fft_rows_in(250, 4000) is asked, then it returns the " +
	"same rows the old rowsIn did",
	() =>
{
	const freq = pinned_row_freq();
	const want: number[] = [];

	/* 1. the old rowsIn, applied to the pinned row centres */
	freq.forEach((f, r) =>
	{
		if (f >= 250 && f < 4000)
			want.push(r);
	});
	assert.ok(want.length > 0);
	assert.deepEqual(fft_rows_in(250, 4000), want);
});
