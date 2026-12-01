// EBU Tech 3341 (meter) and Tech 3342 (LRA) cases that can be synthesised, plus true peak and DR
import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dsp.ts";
import { sine, concat, feed } from "./signals.ts";

const near = (v: number, want: number, tol: number, what: string): void =>
  assert.ok(Math.abs(v - want) <= tol, `${what}: ${v.toFixed(3)} not within ±${tol} of ${want}`);
const run = (sig: Float32Array): Engine => { const e = new Engine({ spectral: false }); feed(e, sig); return e; };
const k1 = (dbfs: number, s: number): Float32Array => sine(1000, dbfs, s);

test("3341 case 1: -23 dBFS stereo sine reads M = S = I = -23.0", () => {
  const e = run(k1(-23, 20)), s = e.snapshot();
  near(s.M, -23, 0.1, "M"); near(s.S, -23, 0.1, "S"); near(s.I, -23, 0.1, "I");
});

test("3341 case 2: -33 dBFS reads -33.0", () => {
  const s = run(k1(-33, 20)).snapshot();
  near(s.M, -33, 0.1, "M"); near(s.S, -33, 0.1, "S"); near(s.I, -33, 0.1, "I");
});

test("3341 case 3: relative gate drops the -36 dB parts", () => {
  near(run(concat(k1(-36, 10), k1(-23, 60), k1(-36, 10))).snapshot().I, -23, 0.1, "I");
});

test("3341 case 4: absolute + relative gates", () => {
  near(run(concat(k1(-72, 10), k1(-36, 10), k1(-23, 60), k1(-36, 10), k1(-72, 10))).snapshot().I, -23, 0.1, "I");
});

test("3341 case 5: -26/-20/-26 integrates to -23.0", () => {
  near(run(concat(k1(-26, 20), k1(-20, 20.1), k1(-26, 20))).snapshot().I, -23, 0.1, "I");
});

test("3342 LRA cases 1-4", () => {
  const lra = (sig: Float32Array): number => run(sig).loudnessRange()[0];
  near(lra(concat(k1(-20, 20), k1(-30, 20))), 10, 1, "case 1");
  near(lra(concat(k1(-20, 20), k1(-15, 20))), 5, 1, "case 2");
  near(lra(concat(k1(-40, 20), k1(-20, 20))), 20, 1, "case 3");
  near(lra(concat(k1(-50, 20), k1(-35, 20), k1(-20, 20), k1(-35, 20), k1(-50, 20))), 15, 1, "case 4");
});

test("true peak finds the inter-sample peak of an fs/4 sine at 45°", () => {
  const s = run(sine(12000, -6.02, 3, { phase: Math.PI / 4 })).snapshot();
  near(s.SPKmax, -9.03, 0.05, "sample peak");
  near(s.TPmax, -6.02, 0.3, "true peak");
});

test("true peak equals sample peak for a 1 kHz sine", () => {
  const s = run(sine(997, -6, 3)).snapshot();
  near(s.TPmax, -6, 0.1, "true peak");
  assert.ok(s.TPmax >= s.SPKmax - 0.01, "TP must not read below sample peak");
});

test("DR of a pure sine is 0 and PLR = TP - I", () => {
  const s = run(sine(1000, -10, 12)).snapshot();
  near(s.DR, 0, 0.5, "DR");
  near(s.PLR, s.TPmax - s.I, 1e-9, "PLR");
});

test("input gain compensation shifts every absolute reading", () => {
  const e = new Engine({ spectral: false });
  e.setGainDb(6.32);
  feed(e, k1(-29.32, 10));
  near(e.snapshot().I, -23, 0.1, "I after +6.32 dB");
});

test("a volume-compensation change drops peaks taken with the stale gain", () => {
  const e = new Engine({ spectral: false });
  e.setGainDb(9.5);
  feed(e, k1(-3, 2)); // volume already raised, old +9.5 dB comp still applied -> fake overs
  assert.ok(e.snapshot().overs > 0);
  e.setGainDb(0);
  feed(e, k1(-3, 2));
  const s = e.snapshot();
  assert.equal(s.overs, 0); near(s.TPmax, -3, 0.1, "TP max after reset");
});
