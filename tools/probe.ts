// offline probe: run a recording (raw f32 stereo 48 kHz, as pw-record writes it) through the engine and print,
// once a second, what the rhythm necklace and chord/progression stages see.
//   pw-record --raw --format f32 --rate 48000 --channels 2 -P stream.capture.sink=true /tmp/x.f32   (play a song, ^C)
//   node tools/probe.ts /tmp/x.f32
import { readFileSync } from "node:fs";
import { Engine } from "../dsp.ts";

const path = process.argv[2];
if (!path) { console.error("usage: node tools/probe.ts <recording.f32>"); process.exit(1); }
const buf = readFileSync(path), sig = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2);
const e = new Engine(), sec = 48000 * 2, f1 = (x: number): string => (Number.isFinite(x) ? x.toFixed(1) : "–");
const seen = new Set<string>();
for (let i = 0, t = 0; i + sec <= sig.length; i += sec, t++) {
  for (let j = 0; j < sec; j += 8192) e.push(sig.subarray(i + j, Math.min(i + sec, i + j + 8192)));
  const s = e.snapshot(), nk = s.neck;
  const layer = (b: number): string => nk ? `[${nk.active[b].join(",")}]${nk.names[b] ? "=" + nk.names[b] : ""}` : "";
  console.log([
    `${String(t + 1).padStart(3)}s`,
    `bpm ${f1(s.bpm)} raw ${f1(s.bpmRaw)} m${s.meter}`,
    nk ? `lo${layer(0)} mid${layer(1)} hi${layer(2)} → ${nk.groove || "∅"}` : "neck: no tempo lock",
    `| ${s.key || "?"}(${s.keyScore.toFixed(2)}) ${s.chordScore > 0.6 ? s.chord : "·"}(${s.chordScore.toFixed(2)})`,
    `hist ${s.timeline.map((c) => c.roman || c.name).join(" ") || s.chords.join(" ")}`,
    `→ ${s.prog ? (s.prog.approx ? "≈" : "") + s.prog.name : "∅"}`,
  ].join("  "));
  for (const c of s.chords) seen.add(c);
}
console.log(`\nchords committed: ${[...seen].join(" ")}`);
