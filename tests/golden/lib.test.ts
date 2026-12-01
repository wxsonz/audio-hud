// PROOF-3: the small number helpers (lib/).
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import * as lib from "./subject_lib.ts";

test("pinned lufs, db, pdb, clamp", () =>
{
	const energies = [0, 1e-9, 1e-4, 0.01, 0.5, 1, 4];

	golden_check("lib_math", {
		lufs: energies.map((e) => lib.lufs(e)),
		db: energies.map((e) => lib.db(e)),
		pdb: energies.map((e) => lib.pdb(e)),
		clamp: [[-1, 0, 1], [0.5, 0, 1], [2, 0, 1], [NaN, 0, 1]]
			.map(([v, lo, hi]) => lib.clamp(v, lo, hi)),
	});
});
