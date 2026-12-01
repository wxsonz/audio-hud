// PROOF-3: the constants and tables every part reads (shared/).
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { subject_constants, subject_tables } from "./subject_shared.ts";

test("pinned constants and tables", () =>
{
	golden_check("shared_constants", {
		constants: subject_constants,
		tables: subject_tables,
	});
});
