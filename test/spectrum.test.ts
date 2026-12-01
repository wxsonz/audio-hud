// calibration of the multi-resolution rows, features, stereo, and the Easy Effects transfer curve
import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine, Transfer, ROWS, rowFreq, rowOfFreq, pdb, XF_BANDS, FMIN, LOG_SPAN } from "../dsp.ts";
import { sine, pink, white, feed } from "./signals.ts";

const near = (v: number, want: number, tol: number, what: string): void =>
  assert.ok(Math.abs(v - want) <= tol, `${what}: ${v.toFixed(3)} not within ±${tol} of ${want}`);

test("rows conserve power: a -20 dBFS sine sums to -20 dB, peaks at its row", () => {
  for (const f of [60, 440, 1000, 5000]) {
    const e = new Engine();
    feed(e, sine(f, -20, 2));
    let p = 0, best = 0;
    for (let r = 0; r < ROWS; r++) { p += 10 ** (e.lastCol[r] / 10); if (e.lastCol[r] > e.lastCol[best]) best = r; }
    near(pdb(p), -20, 0.6, `total power for ${f} Hz`);
    near(best, rowOfFreq(f), 1.5, `peak row for ${f} Hz`);
  }
});

test("pink noise is flat across rows, including the tier seams at 250 Hz and 3 kHz", () => {
  const e = new Engine();
  feed(e, pink(20, 0.1));
  const lt = Array.from(e.lt, (p) => pdb(p));
  const oct: number[] = [];
  for (let f = 40; f <= 12000; f *= 2) {
    const rows = [...Array(ROWS).keys()].filter((r) => rowFreq(r) >= f && rowFreq(r) < f * 2);
    oct.push(rows.reduce((s, r) => s + lt[r], 0) / rows.length);
  }
  const m = oct.reduce((a, b) => a + b) / oct.length;
  for (const [i, v] of oct.entries()) near(v, m, 1.5, `octave ${40 * 2 ** i} Hz vs mean`);
  for (const seam of [250, 3000]) {
    const r = Math.round(rowOfFreq(seam));
    near(lt[r + 4] - lt[r - 4], 0, 1.5, `seam ${seam} Hz`);
  }
  const s = e.snapshot();
  near(s.slope, -3, 0.5, "slope (pink = -3 dB/oct per Hz)");
  for (const [i, d] of s.bal.entries()) near(d, 0, 1.5, `balance band ${i}`);
  assert.ok(s.cutoff > 18000, `full-band pink cutoff ${s.cutoff}`);
});

test("centroid and tuning of a sine", () => {
  const e = new Engine();
  feed(e, sine(1000, -20, 4));
  near(e.snapshot().centroid, 1000, 30, "centroid");
});

test("stereo: in phase, anti-phase, and level offset", () => {
  const a = new Engine(); feed(a, pink(4, 0.1));
  let s = a.snapshot();
  near(s.side, 0, 0.01, "in-phase side"); near(s.corr, 1, 0.01, "in-phase corr"); near(s.monoLoss, 0, 0.1, "mono loss");
  const b = new Engine(); feed(b, sine(500, -20, 4, { right: -1 }));
  s = b.snapshot();
  near(s.side, 1, 0.01, "anti-phase side"); near(s.corr, -1, 0.01, "anti-phase corr");
  const c = new Engine(); feed(c, sine(500, -20, 4, { right: 0.5 }));
  near(c.snapshot().lr, -6.02, 0.1, "L/R");
});

test("transfer curve: B = A delayed 100 samples at -6 dB reads -6 dB, coherent, 2.08 ms", () => {
  const x = new Transfer(), a = white(6, 0.1), b = new Float32Array(a.length);
  for (let i = 200; i < a.length; i++) b[i] = a[i - 200] * 0.5; // 100 frames = 200 interleaved values
  for (let i = 0; i < a.length; i += 8192) { x.pushA(a.subarray(i, i + 8192)); x.pushB(b.subarray(i, i + 8192)); }
  const r = x.update();
  assert.ok(r, "no result");
  near(r.delayMs, (100 / 48000) * 1000, 0.03, "delay");
  for (let i = 0; i < XF_BANDS; i++) {
    const f = FMIN * Math.exp((LOG_SPAN * (i + 0.5)) / XF_BANDS);
    if (f < 100 || f > 15000) continue;
    near(r.h[i], -6.02, 0.5, `H at ${f.toFixed(0)} Hz`);
    assert.ok(r.coh[i] > 0.9, `coherence at ${f.toFixed(0)} Hz: ${r.coh[i]}`);
  }
});
