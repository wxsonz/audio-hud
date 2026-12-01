// audio-hud worker: the audio clock. Streams /pcm, runs the Engine at a fixed hop, posts results to the page.
// A second stream (the `heard` tap, after Easy Effects) is opened only while the page asks for it.
import { Engine, Transfer } from "./dsp.js";

type Status = { state: string; tap?: string | null; sink?: string | null; desc?: string };
const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, transfer);

const eng = new Engine();
let heardEng: Engine | null = null, xfer: Transfer | null = null;
let paused = false, gen = 0, heardGen = 0;
let msAcc = 0, hopAcc = 0, lastLoadAt = performance.now();

async function pump(url: string, onChunk: (f: Float32Array) => void, alive: () => boolean, status: (s: Status) => void): Promise<void> {
  while (alive()) {
    let rd: ReadableStreamDefaultReader<Uint8Array> | null = null;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok || !res.body) throw new Error(`http ${res.status}`);
      let desc = res.headers.get("x-sink-desc") ?? "";
      try { desc = decodeURIComponent(desc); } catch { /* keep raw */ }
      status({ state: "live", tap: res.headers.get("x-tap"), sink: res.headers.get("x-sink"), desc });
      rd = res.body.getReader();
      let carry = new Uint8Array(0);
      while (alive()) {
        const { value, done } = await rd.read();
        if (done) break;
        let buf = value;
        if (carry.length) { buf = new Uint8Array(carry.length + value.length); buf.set(carry); buf.set(value, carry.length); }
        const frames = buf.length >> 3; // f32 stereo = 8 bytes per frame
        if (frames) onChunk(new Float32Array(buf.slice(0, frames * 8).buffer));
        carry = buf.slice(frames * 8);
      }
    } catch { /* server restarting or sink missing: retry */ }
    try { await rd?.cancel(); } catch { /* already closed */ }
    if (!alive()) return;
    status({ state: "reconnecting" });
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const onTrack = (f: Float32Array): void => {
  if (paused) return;
  const t0 = performance.now(), h0 = eng.hops;
  eng.push(f);
  xfer?.pushA(f); // raw (uncompensated): the curve is Easy Effects alone
  msAcc += performance.now() - t0; hopAcc += eng.hops - h0;
};
const onHeard = (f: Float32Array): void => {
  if (paused) return;
  heardEng?.push(f);
  xfer?.pushB(f);
};

function start(query: string): void { // query: "tap=track" · "tap=heard" · "tap=apps&only=spotify" …
  const g = ++gen;
  void pump(`/pcm?${query}`, onTrack, () => g === gen, (s) => post({ t: "status", which: "track", ...s }));
}
function heard(on: boolean): void {
  if (on && !heardEng) {
    heardEng = new Engine({ spectral: false });
    xfer = new Transfer();
    const g = ++heardGen;
    void pump("/pcm?tap=heard", onHeard, () => g === heardGen, (s) => post({ t: "status", which: "heard", ...s }));
  } else if (!on && heardEng) {
    heardGen++; heardEng = null; xfer = null;
    post({ t: "status", which: "heard", state: "off" });
  }
}

self.onmessage = (ev: MessageEvent): void => {
  const m = ev.data;
  if (m.t === "start") start(m.q || `tap=${encodeURIComponent(m.tap || "track")}`);
  else if (m.t === "reset") { eng.reset(); heardEng?.reset(); }
  else if (m.t === "gain") eng.setGainDb(m.db);
  else if (m.t === "pause") paused = !!m.on;
  else if (m.t === "heard") heard(!!m.on);
};

// ~60 Hz: new spectrogram columns, radar state, onset function
setInterval(() => {
  const c = eng.takeCols();
  if (!c) return;
  post({ t: "cols", n: c.n, db: c.db, dx: c.dx, dy: c.dy }, [c.db.buffer, c.dx.buffer, c.dy.buffer]);
  post({ t: "radar", x: eng.radarX.slice(), y: eng.radarY.slice(), lev: eng.radarLev.slice() });
  const o = eng.takeOdf();
  if (o) post({ t: "odf", v: o }, [o.buffer]);
}, 16);

// 10 Hz: numbers, lane samples, DSP load
setInterval(() => {
  const now = performance.now();
  const load = msAcc / Math.max(1, now - lastLoadAt), dspMs = hopAcc ? msAcc / hopAcc : 0;
  msAcc = 0; hopAcc = 0; lastLoadAt = now;
  const h = heardEng ? heardEng.snapshot() : null;
  const lt = Float32Array.from(eng.lt, (p) => 10 * Math.log10(p + 1e-20)); // long-term spectrum for the tone tile
  post({ t: "stats", s: eng.snapshot(), lt, x: { load, dspMs, heard: h ? { M: h.M, S: h.S, I: h.I, TP: h.TP, TPmax: h.TPmax } : null } }, [lt.buffer]);
  const lanes = eng.takeLanes();
  if (lanes.length) post({ t: "lane", v: lanes });
}, 100);

// 2 Hz: tempo votes / beat grid, Easy Effects transfer curve
setInterval(() => {
  post({ t: "tempo", ...eng.tempoView() });
  if (xfer) {
    const r = xfer.update();
    if (r) post({ t: "ee", h: r.h, coh: r.coh, delayMs: r.delayMs });
  }
}, 500);
