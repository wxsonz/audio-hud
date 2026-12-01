// PROOF-3: the log-frequency row mapping (dsp/fft).
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import * as fft from "./subject_fft.ts";
import { subject_constants } from "./subject_shared.ts";

test("pinned row edges, centres and inverse", () =>
{
	const count = subject_constants.ROWS + 1;
	const rows = Array.from({ length: count }, (_, r) => r);

	golden_check("fft_rows", {
		row_edge: rows.map((r) => fft.rowEdge(r)),
		row_freq: rows.slice(0, -1).map((r) => fft.rowFreq(r)),
		row_of_freq: [20, 50, 100, 440, 1000, 4000, 10000, 20000]
			.map((f) => fft.rowOfFreq(f)),
	});
});
