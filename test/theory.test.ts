// chords with sevenths, roman numerals + function, named progressions, modes, rhythm necklaces
import { test } from "node:test";
import assert from "node:assert/strict";
import { Engine, bestChord, romanOf, matchProgression, findLoop, parseRoman, modeOf, nameNecklace, euclid, NOTES } from "../dsp.ts";
import { tones, drums, concat, feed } from "./signals.ts";

const chroma = (notes: string[]): number[] => { const c = new Array(12).fill(0.05); for (const n of notes) c[NOTES.indexOf(n)] = 1; return c; };
const tok = (key: number, chords: [string, string][]): [number, string][] => chords.map(([r, c]) => [(NOTES.indexOf(r) - key + 12) % 12, c]);

test("chord templates: triads stay triads, sevenths are named", () => {
  assert.equal(bestChord(chroma(["A", "C", "E"])).name, "Am");
  assert.equal(bestChord(chroma(["G", "B", "D", "F"])).name, "G7");
  assert.equal(bestChord(chroma(["C", "E", "G", "B"])).name, "Cmaj7");
  assert.equal(bestChord(chroma(["D", "F", "A", "C"])).name, "Dm7");
  assert.equal(bestChord(chroma(["C", "E", "G"])).name, "C");
});

test("roman numerals and functions", () => {
  const C = 0, A = 9;
  assert.deepEqual(romanOf(C, false, 7, "7"), { roman: "V7", func: "dominant", kind: "dominant" });
  assert.equal(romanOf(C, false, 9, "min").func, "tonic");
  assert.equal(romanOf(C, false, 10, "maj").roman, "♭VII");
  assert.equal(romanOf(C, false, 10, "maj").kind, "borrowed");
  const e7 = romanOf(C, false, 4, "7"); // the Just-the-Two-of-Us III7 is V7 of vi
  assert.equal(e7.roman, "III7"); assert.equal(e7.func, "V7/vi"); assert.equal(e7.kind, "secondary");
  assert.equal(romanOf(C, false, 5, "min").roman, "iv");
  assert.equal(romanOf(C, false, 5, "min").kind, "borrowed");
  assert.equal(romanOf(A, true, 4, "maj").func, "dominant"); // harmonic-minor V
  assert.equal(romanOf(A, true, 7, "maj").roman, "VII");
  assert.equal(romanOf(A, true, 5, "maj").func, "subdominant");
});

test("named progressions, any rotation of a loop, minor keys via the relative major", () => {
  assert.deepEqual(parseRoman("♭VII"), [10, "M"]);
  assert.equal(matchProgression(tok(0, [["F", "M"], ["G", "M"], ["E", "m"], ["A", "m"]]))?.jp, "王道進行");
  assert.equal(matchProgression(tok(0, [["E", "m"], ["A", "m"], ["F", "M"], ["G", "M"]]))?.jp, "王道進行"); // rotated loop
  assert.equal(matchProgression(tok(0, [["F", "M"], ["E", "M"], ["A", "m"]]))?.jp, "丸サ進行");
  assert.equal(matchProgression(tok(0, [["A", "m"], ["F", "M"], ["G", "M"], ["C", "M"]]))?.jp, "小室進行");
  assert.equal(matchProgression(tok(0, [["D", "m"], ["G", "M"], ["C", "M"]]))?.name, "ii–V–I");
  // A minor i–VI–III–VII, tokens taken against the relative major (C): the Axis loop
  assert.equal(matchProgression(tok(0, [["A", "m"], ["F", "M"], ["C", "M"], ["G", "M"]]))?.name, "Axis (I–V–vi–IV)");
  assert.equal(matchProgression(tok(0, [["C", "M"], ["F", "M"]])), null);
});

test("progressions survive one slip: an extra chord, or a chord read as its relative", () => {
  // Royal Road (F G Em Am) with a passing C slipped in between G and Em
  const ins = matchProgression(tok(0, [["F", "M"], ["G", "M"], ["C", "M"], ["E", "m"], ["A", "m"]]));
  assert.equal(ins?.jp, "王道進行"); assert.equal(ins?.approx, true); assert.equal(ins?.span, 5);
  // Axis (C G Am F) with Am misread as C, which shares two of its notes
  const sub = matchProgression(tok(0, [["C", "M"], ["G", "M"], ["C", "M"], ["F", "M"]]));
  assert.equal(sub?.name, "Axis (I–V–vi–IV)"); assert.equal(sub?.approx, true);
  // exact still wins and is not marked approximate
  assert.equal(matchProgression(tok(0, [["C", "M"], ["G", "M"], ["A", "m"], ["F", "M"]]))?.approx, undefined);
  // two slips is too many; a bare two-chord vamp stays unnamed; 3-chord cadences don't take substitutions
  assert.equal(matchProgression(tok(0, [["C", "M"], ["E", "m"], ["C", "M"], ["F", "M"]])), null);
  assert.equal(matchProgression(tok(0, [["C", "M"], ["F", "M"], ["C", "M"], ["F", "M"]])), null);
  assert.equal(matchProgression(tok(0, [["D", "m"], ["G", "M"], ["A", "m"]])), null); // ii–V–vi is a deceptive cadence, not ii–V–I
  // new entries
  assert.equal(matchProgression(tok(0, [["C", "M"], ["A#", "M"], ["F", "M"]]))?.name, "Mixolydian (I–♭VII–IV)");
  assert.equal(matchProgression(tok(0, [["A", "m"], ["G", "M"], ["F", "M"]]))?.name, "Aeolian loop (i–♭VII–♭VI)");
  assert.equal(matchProgression(tok(0, [["A", "m"], ["G", "M"], ["F", "M"], ["E", "M"]]))?.name, "Andalusian cadence");
});

test("a sus chord stands in for major or minor on its root", () => {
  // Royal Road in C with G as Gsus4 and Em as Esus4
  assert.equal(matchProgression(tok(0, [["F", "M"], ["G", "s"], ["E", "s"], ["A", "m"]]))?.jp, "王道進行");
  assert.equal(findLoop(tok(0, [["A", "m"], ["G", "s"], ["A", "m"], ["G", "M"]])), 2);
});

test("unnamed chord loops: a 2–4 chord cycle heard twice", () => {
  assert.equal(findLoop(tok(11, [["B", "m"], ["E", "m"], ["B", "m"], ["E", "m"]])), 2); // i–iv vamp
  assert.equal(findLoop(tok(0, [["C", "M"], ["D", "m"], ["E", "m"], ["C", "M"], ["D", "m"], ["E", "m"]])), 3);
  assert.equal(findLoop(tok(0, [["C", "M"], ["D", "m"], ["E", "m"], ["C", "M"], ["D", "m"]])), 0); // not yet twice round
});

test("chords: dense flat chroma stays a triad; a key prefers its own chords over chromatic misreads", () => {
  const dense = (notes: string[]): number[] => { const c = new Array(12).fill(0.7); for (const n of notes) c[NOTES.indexOf(n)] = 1; return c; };
  assert.equal(bestChord(dense(["B", "D", "F#"])).name, "Bm"); // flat background: not Bm7, not the Gmaj7 around it
  // Gm by a hair with no key; in B minor its diatonic neighbour G (♭VI) wins
  const amb = [0.08, 0.02, 1, 0.24, 0.16, 0.17, 0.08, 0.29, 0.07, 0.74, 0.78, 0.73];
  assert.equal(bestChord(amb).name, "Gm");
  assert.equal(bestChord(amb, [11, true]).name, "G");
});

test("modes from the degrees that tell them apart", () => {
  const prof = (tonic: string, degs: number[]): number[] => { const p = new Array(12).fill(0.02); const t = NOTES.indexOf(tonic); for (const d of degs) p[(t + d) % 12] = 1; return p; };
  assert.equal(modeOf(prof("D", [0, 2, 3, 5, 7, 9, 10]), 2, true).name, "Dorian");
  assert.equal(modeOf(prof("D", [0, 2, 3, 5, 7, 8, 11]), 2, true).name, "harmonic minor");
  assert.equal(modeOf(prof("E", [0, 1, 3, 5, 7, 8, 10]), 4, true).name, "Phrygian");
  assert.equal(modeOf(prof("G", [0, 2, 4, 5, 7, 9, 10]), 7, false).name, "Mixolydian");
  assert.equal(modeOf(prof("F", [0, 2, 4, 6, 7, 9, 11]), 5, false).name, "Lydian");
  assert.equal(modeOf(prof("C", [0, 2, 4, 5, 7, 9, 11]), 0, false).name, "Ionian (major)");
});

test("rhythm necklaces: named shapes in any rotation, Euclidean rhythms, grooves", () => {
  assert.deepEqual(euclid(3, 8), [0, 3, 6]);
  const clave = nameNecklace([[], [4, 7, 10, 14, 0], []], 16); // son clave started elsewhere on the circle
  assert.equal(clave.names[1], "son clave");
  const tres = nameNecklace([[0, 6, 12], [], []], 16);
  assert.equal(tres.names[0], "tresillo (3+3+2)"); assert.equal(tres.euclid[0], "E(3,8)");
  assert.equal(nameNecklace([[0, 4, 8, 12], [], [3, 6, 11, 14]], 16).groove, "dembow (reggaeton)");
  assert.equal(nameNecklace([[0, 4, 8, 12], [4, 12], []], 16).groove, "four on the floor + backbeat");
  // real kits have strays: a ghost snare and one beat of kick bleed still read as a backbeat
  assert.equal(nameNecklace([[0, 8], [4, 12, 15], []], 16).groove, "rock / pop beat");
  assert.equal(nameNecklace([[0, 10], [0, 4, 12], []], 16).groove, "breakbeat");
  assert.equal(nameNecklace([[0, 7, 10], [8], []], 16).groove, "half-time");
  // but a mid band hitting every beat is not a backbeat, and a busy layer is not a kit name
  assert.equal(nameNecklace([[0, 8], [0, 4, 8, 12], []], 16).names[1], "");
  assert.equal(nameNecklace([[0, 2, 6, 8, 10], [], []], 16).names[0], "");
});

test("engine: a I–V–vi–IV song in C is named as the Axis loop with numerals in the key", () => {
  const C = [261.63, 329.63, 392.0], G = [196.0, 246.94, 293.66], Am = [220.0, 261.63, 329.63], F = [174.61, 220.0, 261.63];
  const e = new Engine();
  feed(e, concat(...Array.from({ length: 4 }, () => [C, G, Am, F].map((c) => tones(c, 2))).flat()));
  const s = e.snapshot();
  assert.equal(s.prog?.name, "Axis (I–V–vi–IV)", `key ${s.key} timeline ${s.timeline.map((t) => t.roman).join(" ")}`);
  assert.ok(s.mode, "mode");
});

test("engine: kick on every beat + backbeat snare reads as four on the floor", () => {
  const s = (() => { const e = new Engine(); feed(e, drums(120, 24, [[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"], [1, "snare"], [3, "snare"]])); return e.snapshot(); })();
  assert.ok(s.neck, "necklace");
  assert.equal(s.neck!.names[0], "four on the floor", JSON.stringify(s.neck!.active));
});
