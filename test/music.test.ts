// tempo, swing, chords, key and tuning on synthetic music
import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../dsp.ts";
import { drums, tones, concat, mix, feed } from "./signals.ts";

const lock = (sig: Float32Array): Engine => { const e = new Engine(); feed(e, sig); return e; };

test("click track at 128 BPM locks to 128", () => {
  const s = lock(drums(128, 20, [[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"], [0.5, "hat"], [1.5, "hat"], [2.5, "hat"], [3.5, "hat"], [1, "snare"], [3, "snare"]])).snapshot();
  assert.ok(Math.abs(s.bpm - 128) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw}`);
});

test("drum & bass at 174 BPM locks to 174", () => {
  const s = lock(drums(174, 20, [[0, "kick"], [2.5, "kick"], [1, "snare"], [3, "snare"], ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((p) => [p, "hat"] as [number, "hat"])])).snapshot();
  assert.ok(Math.abs(s.bpm - 174) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw}`);
});

test("soft 808 trap at 150 BPM locks to 150", () => {
  const s = lock(drums(150, 24, [[0, "808"], [1.5, "808"], [2.5, "808"], [1, "snare"], [3, "snare"], ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((p) => [p, "hat"] as [number, "hat"])])).snapshot();
  assert.ok(Math.abs(s.bpm - 150) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw} conf ${s.bpmConf}`);
});

test("swing: straight hats read ~50%, triplet-swung hats ~67%", () => {
  const base: [number, "kick" | "snare" | "hat"][] = [[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"], [1, "snare"], [3, "snare"]];
  const straight = lock(drums(120, 20, [...base, ...[0.5, 1.5, 2.5, 3.5].map((p) => [p, "hat"] as [number, "hat"])])).snapshot();
  const swung = lock(drums(120, 20, [...base, ...[0.667, 1.667, 2.667, 3.667].map((p) => [p, "hat"] as [number, "hat"])])).snapshot();
  assert.ok(Math.abs(straight.swing - 50) <= 5, `straight swing ${straight.swing}`);
  assert.ok(Math.abs(swung.swing - 67) <= 5, `swung swing ${swung.swing}`);
});

test("C major triad reads as chord C", () => {
  const s = lock(tones([261.63, 329.63, 392.0], 6)).snapshot();
  assert.equal(s.chord, "C");
});

test("I-IV-V-I in G major reads as key G major", () => {
  const G = [196.0, 246.94, 293.66], C = [261.63, 329.63, 392.0], D = [293.66, 369.99, 440.0];
  const prog = concat(...Array.from({ length: 4 }, () => [G, C, D, G].map((c) => tones(c, 2))).flat());
  const s = lock(prog).snapshot();
  assert.equal(s.key, "G major", `top: ${JSON.stringify(s.keyTop)}`);
  assert.equal(s.camelot, "9B");
});

test("A440 detuned by +20 cents reads tuning +20", () => {
  const s = lock(mix(tones([440 * 2 ** (20 / 1200)], 8), tones([554.37 * 2 ** (20 / 1200)], 8))).snapshot();
  assert.ok(Math.abs(s.tune - 20) <= 3, `tune ${s.tune}`);
});

test("tresillo accents over an even eighth stream at 113 BPM lock to 113, not the 150 dotted-eighth cross-rhythm", () => {
  // the trap seen on a real hot-jazz/tango track: 3+3+2 sixteenth accents (808 + snare) repeat every 3 sixteenths = 150 BPM,
  // but the eighths underneath (hats on beats and off-beats) belong to 113; the old beat + half-bar comb locked 150
  const pat: [number, "808" | "snare" | "hat"][] = [];
  for (const half of [0, 2]) for (const p of [0, 0.75, 1.5]) pat.push([half + p, "808"], [half + p, "snare"]);
  for (let e = 0; e < 8; e++) pat.push([e / 2, "hat"]);
  const s = lock(drums(113, 24, pat)).snapshot();
  assert.ok(Math.abs(s.bpm - 113) <= 1, `bpm ${s.bpm} raw ${s.bpmRaw}`);
});
