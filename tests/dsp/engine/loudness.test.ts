// Moved from test/loudness.test.ts: true peak, DR and gain compensation
// (the EBU cases are B2 in engine.test.ts, the gain rule is B6).
import { test } from "node:test";
import assert from "node:assert/strict";
import
{
	engine_create, engine_push, engine_set_gain_db, engine_snapshot,
} from "../../../dsp/engine/index.ts";
import type { t_engine } from "../../../dsp/engine/index.ts";
import { feed, sine } from "../../support/signals.ts";

function near(v: number, want: number, tol: number, what: string): void
{
	assert.ok(Math.abs(v - want) <= tol,
		`${what}: ${v.toFixed(3)} not within +-${tol} of ${want}`);
}

/* a loudness-only engine that has heard `sig` */
function run(sig: Float32Array): t_engine
{
	const e = engine_create({ spectral: false });

	feed((p) => engine_push(e, p), sig);
	return e;
}

test("true peak finds the inter-sample peak of an fs/4 sine at 45 deg", () =>
{
	const s = engine_snapshot(
		run(sine(12000, -6.02, 3, { phase: Math.PI / 4 })));

	near(s.SPKmax, -9.03, 0.05, "sample peak");
	near(s.TPmax, -6.02, 0.3, "true peak");
});

test("true peak equals sample peak for a 1 kHz sine", () =>
{
	const s = engine_snapshot(run(sine(997, -6, 3)));

	near(s.TPmax, -6, 0.1, "true peak");
	assert.ok(s.TPmax >= s.SPKmax - 0.01, "TP must not read below sample peak");
});

test("DR of a pure sine is 0 and PLR = TP - I", () =>
{
	const s = engine_snapshot(run(sine(1000, -10, 12)));

	near(s.DR, 0, 0.5, "DR");
	near(s.PLR, s.TPmax - s.I, 1e-9, "PLR");
});

test("input gain compensation shifts every absolute reading", () =>
{
	const e = engine_create({ spectral: false });

	engine_set_gain_db(e, 6.32);
	feed((p) => engine_push(e, p), sine(1000, -29.32, 10));
	near(engine_snapshot(e).I, -23, 0.1, "I after +6.32 dB");
});
