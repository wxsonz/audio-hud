// Tests of lib/, one per behaviour of lib/CONTRACT.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	lib_clamp, lib_db, lib_ease, lib_is_finite, lib_lufs, lib_mean, lib_pdb,
	lib_store_create,
} from "../../lib/index.ts";

test("B1 the helpers give the numbers the old dsp.ts gave", () =>
{
	assert.equal(lib_lufs(1), -0.691);
	assert.equal(lib_db(1), 20 * Math.log10(1 + 1e-12));
	assert.equal(lib_pdb(0.5), 10 * Math.log10(0.5 + 1e-20));
	assert.equal(lib_clamp(5, 0, 1), 1);
	assert.equal(lib_clamp(-5, 0, 1), 0);
	assert.equal(lib_clamp(0.25, 0, 1), 0.25);
	assert.equal(lib_ease(1, 1), 1 - Math.exp(-1));
});

test("B2 clamp of NaN stays NaN", () =>
{
	assert.ok(Number.isNaN(lib_clamp(NaN, 0, 1)));
	assert.ok(!lib_is_finite(NaN));
	assert.ok(lib_is_finite(0));
});

test("B3 a missing or throwing storage never throws", () =>
{
	const none = lib_store_create("p", null);
	const bad = lib_store_create("p", {
		getItem: () => { throw new Error("blocked"); },
		setItem: () => { throw new Error("blocked"); },
	});

	assert.equal(none.get("a"), null);
	none.set("a", "1");
	assert.equal(bad.get("a"), null);
	bad.set("a", "1");
	const kept = new Map<string, string>();
	const ok = lib_store_create("p", {
		getItem: (k) => kept.get(k) ?? null,
		setItem: (k, v) => { kept.set(k, v); },
	});

	ok.set("a", "1");
	assert.equal(ok.get("a"), "1");
	assert.equal(kept.get("p.a"), "1");
});

test("B4 the mean of nothing is 0", () =>
{
	assert.equal(lib_mean([]), 0);
	assert.equal(lib_mean([1, 2, 3]), 2);
});
