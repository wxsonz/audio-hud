// PROOF-3: the Easy Effects transfer-curve estimator, fed A and a delayed,
// filtered copy B in 8192-value pieces; update() is read every 0.5 s as the
// worker does.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { filtered_copy, pink, RATE } from "./signals.ts";
import * as subject from "./subject_transfer.ts";

test("pinned transfer curve: 10 ms delay, -3 dB, one-pole low-pass", () =>
{
	const x = subject.subject_transfer_create();
	const a = pink(14, 0.1, 31, true);
	const b = filtered_copy(a, 480, 0.7, 0.35);
	const piece = 8192;
	const every = RATE; /* interleaved values: 0.5 s */
	const updates: unknown[] = [];
	let next_read = every;

	for (let i = 0; i < a.length; i += piece)
	{
		subject.subject_transfer_push_a(x, a.subarray(i, i + piece));
		subject.subject_transfer_push_b(x, b.subarray(i, i + piece));
		if (i >= next_read)
		{
			next_read += every;
			updates.push(subject.subject_transfer_update(x));
		}
	}
	const last = subject.subject_transfer_update(x);

	golden_check("transfer_curve", { updates, last });
});
