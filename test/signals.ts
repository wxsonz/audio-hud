// synthetic test signals (interleaved stereo Float32 at 48 kHz) and a helper to feed an Engine
import { RATE } from "../dsp.ts";

export const amp = (dbfs: number): number => 10 ** (dbfs / 20);

export function sine(freq: number, dbfs: number, seconds: number, opts: { phase?: number; right?: number } = {}): Float32Array {
  const n = Math.round(seconds * RATE), out = new Float32Array(n * 2), a = amp(dbfs), ph = opts.phase ?? 0, rr = opts.right ?? 1;
  for (let i = 0; i < n; i++) {
    const v = a * Math.sin((2 * Math.PI * freq * i) / RATE + ph);
    out[2 * i] = v; out[2 * i + 1] = v * rr;
  }
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function mix(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] += p[i];
  return out;
}

export function rng(seed = 1): () => number { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** pink noise (Paul Kellet's refined filter), same in both channels unless `decorrelate` */
export function pink(seconds: number, rms: number, seed = 7, decorrelate = false): Float32Array {
  const n = Math.round(seconds * RATE), out = new Float32Array(n * 2);
  for (let ch = 0; ch < 2; ch++) {
    const r = rng(decorrelate ? seed + ch : seed);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      out[2 * i + ch] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
  }
  let s = 0;
  for (let i = 0; i < out.length; i++) s += out[i] * out[i];
  const g = rms / Math.sqrt(s / out.length);
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}

export function white(seconds: number, rms: number, seed = 3): Float32Array {
  const n = Math.round(seconds * RATE), out = new Float32Array(n * 2), r = rng(seed), g = rms * Math.sqrt(3);
  for (let i = 0; i < n; i++) { const v = (r() * 2 - 1) * g; out[2 * i] = v; out[2 * i + 1] = v; }
  return out;
}

/** drum pattern: events [beatPosition, kind] repeated every `bar` beats */
export function drums(bpm: number, seconds: number, pattern: [number, "kick" | "808" | "snare" | "hat"][], bar = 4): Float32Array {
  const n = Math.round(seconds * RATE), out = new Float32Array(n * 2), beat = (60 / bpm) * RATE, r = rng(11);
  for (let b0 = 0; b0 * beat < n; b0 += bar) {
    for (const [pos, kind] of pattern) {
      const start = Math.round((b0 + pos) * beat);
      const len = kind === "808" ? 0.5 * RATE : kind === "kick" ? 0.15 * RATE : kind === "snare" ? 0.12 * RATE : 0.03 * RATE;
      for (let i = 0; i < len && start + i < n; i++) {
        const t = i / RATE;
        let v = 0;
        if (kind === "kick") v = 0.6 * Math.sin(2 * Math.PI * (50 + 120 * Math.exp(-t * 40)) * t) * Math.exp(-t * 18);
        else if (kind === "808") v = 0.5 * Math.sin(2 * Math.PI * 49 * t) * Math.min(1, t / 0.015) * Math.exp(-t * 4);
        else if (kind === "snare") v = 0.3 * (r() * 2 - 1) * Math.exp(-t * 30);
        else v = 0.06 * (r() * 2 - 1) * Math.exp(-t * 120);
        out[2 * (start + i)] += v; out[2 * (start + i) + 1] += v;
      }
    }
  }
  return out;
}

/** chord tones (Hz) with 4 decaying harmonics */
export function tones(freqs: number[], seconds: number, level = 0.08): Float32Array {
  const n = Math.round(seconds * RATE), out = new Float32Array(n * 2);
  for (const f of freqs) for (let h = 1; h <= 4; h++) {
    const a = level / h;
    for (let i = 0; i < n; i++) { const v = a * Math.sin((2 * Math.PI * f * h * i) / RATE); out[2 * i] += v; out[2 * i + 1] += v; }
  }
  return out;
}

export function feed(e: { push(f: Float32Array): void }, sig: Float32Array, chunk = 4096): void {
  for (let i = 0; i < sig.length; i += chunk * 2) e.push(sig.subarray(i, Math.min(sig.length, i + chunk * 2)));
}
