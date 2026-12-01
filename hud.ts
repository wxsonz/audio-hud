// audio-hud page: renderer + UI only. All analysis runs in worker.ts on the audio clock (see PLAN.md).
// Plain TS + DOM + canvas; served type-stripped by server.ts.
import type { Stats, Lane, TempoView } from "./dsp.ts";
import { ROWS, NOTES, BAL, BPM_MIN, BPM_MAX, NB, RADAR_BANDS, FMIN, FMAX, LOG_SPAN, HOP, RATE, XF_BANDS, PRIOR,
  WIDTH_BANDS, noteOf, clamp } from "./dsp.js";

const COL_S = HOP / RATE; // seconds per spectrogram column (1 column = 1 device px)
const ORATE = RATE / HOP;
const HCOLS = 4096; // spectrogram history (~44 s): survives resizes, re-colours on palette/gain/tilt
const SPEC_FLOOR = -90, SPEC_RANGE = 84; // row dB → colour
const R_FLOOR = -66, R_CEIL = -6; // radar radius range (band dB)
const LANE_RES = 0.5; // seconds per lane bin
const HIST = 200; // loudness history: 100 ms steps (20 s)
const ODF_KEEP = 1024;
const HIDDEN_MS = 1000, IDLE_MS = 250; // hidden: 1 fps; idle: 4 fps
// visible: moving things (spectrogram, radar, rhythm, necklace, stereo) at FAST_FPS, tiles whose data comes at 10 Hz at
// SLOW_FPS. Every vsync on a 240 Hz panel measured ~120 fps reached, GPU process pinned at 100 % of a core.
const FAST_FPS = 60, SLOW_FPS = 30;

// ---------- small helpers ----------
const fmt = (v: number, d = 1): string => (Number.isFinite(v) && v > -200 ? v.toFixed(d) : "–");
const sgn = (v: number, d = 1): string => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${v.toFixed(d)}` : "–");
const pad = (s: string, n: number): string => s.padStart(n);
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const hz = (f: number): string => (!Number.isFinite(f) ? "–" : f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)}k` : f.toFixed(0));
const mmss = (s: number): string => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "–");
const pdb = (p: number): number => 10 * Math.log10(p + 1e-20);
const ease = (dt: number, tau: number): number => 1 - Math.exp(-dt / tau);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const store = {
  get(k: string): string | null { try { return localStorage.getItem(`audio-hud.${k}`); } catch { return null; } },
  set(k: string, v: string): void { try { localStorage.setItem(`audio-hud.${k}`, v); } catch { /* private mode */ } },
};

// ---------- theme (ghostty_colour_sync roles, or the app/custom theme.json) ----------
type Theme = Record<string, string>;
const APP_DEFAULT: Theme = {
  bg: "#0b0a0c", fg: "#ddd6cb", muted: "#6f6a64", subtle: "#9a938a", surface0: "#161517", surface1: "#1f1d1f",
  surface2: "#2c292b", accent: "#ffb23c", red: "#ff5a4a", orange: "#e8540a", yellow: "#ffd04a", green: "#5aff6e",
  blue: "#28c8ff", cyan: "#28c8ff", magenta: "#ff46be",
};
let T: Theme = { ...APP_DEFAULT };
const hex = (h: string): number[] => {
  const v = (h || "#000000").replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
};
const rgba = (h: string, a: number): string => { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; };
// colour grammar: ok / caution / over come from the theme's green / yellow / red; accent = "current value" only
const OK = (): string => T.green, WARN = (): string => T.yellow, BAD = (): string => T.red;

// ---------- palettes ----------
type Stop = [number, number, number, number];
const PALETTES: Record<string, Stop[]> = {
  theme: [],
  flame: [[0, 11, 10, 12], [0.16, 48, 6, 22], [0.36, 150, 18, 12], [0.56, 232, 84, 10], [0.76, 255, 184, 40], [0.9, 255, 236, 150], [1, 255, 255, 240]],
  magma: [[0, 4, 3, 10], [0.25, 59, 15, 112], [0.5, 140, 41, 129], [0.7, 222, 73, 104], [0.86, 254, 159, 109], [1, 252, 253, 191]],
  ice: [[0, 6, 8, 14], [0.3, 12, 40, 92], [0.55, 30, 110, 190], [0.8, 140, 210, 240], [1, 245, 252, 255]],
  viridis: [[0, 10, 6, 20], [0.12, 68, 1, 84], [0.35, 59, 82, 139], [0.58, 33, 145, 140], [0.8, 94, 201, 98], [1, 253, 231, 37]],
  spectral: [[0, 10, 10, 20], [0.15, 40, 20, 110], [0.3, 20, 90, 200], [0.45, 20, 180, 170], [0.6, 120, 210, 60], [0.75, 250, 210, 40], [0.88, 250, 110, 30], [1, 255, 240, 240]],
  mono: [[0, 10, 10, 12], [1, 240, 240, 240]],
};
const PAL_NAMES = [...Object.keys(PALETTES), "stereo"];
let palName = "theme";
let followGhostty = true;
const palKey = (): string => `palette.${followGhostty ? "ghostty" : "app"}`;
const LUT = new Uint8ClampedArray(256 * 3);
let bandColor: string[] = [];
function buildLut(stops: Stop[]): void {
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, r0, g0, b0] = stops[k], [t1, r1, g1, b1] = stops[k + 1];
    const u = clamp((t - t0) / (t1 - t0), 0, 1);
    LUT[i * 3] = r0 + (r1 - r0) * u; LUT[i * 3 + 1] = g0 + (g1 - g0) * u; LUT[i * 3 + 2] = b0 + (b1 - b0) * u;
  }
}
const lutCss = (t: number): string => { const i = Math.round(clamp(t, 0, 1) * 255) * 3; return `rgb(${LUT[i]},${LUT[i + 1]},${LUT[i + 2]})`; };
// stereo palette: colour = direction (same mapping as the radar), brightness = level
let C_L = hex(APP_DEFAULT.blue), C_R = hex(APP_DEFAULT.magenta), C_F = hex(APP_DEFAULT.fg);
let C_B = hex(APP_DEFAULT.green), C_D = hex(APP_DEFAULT.muted), C_BG = hex(APP_DEFAULT.bg);
let C_LO = hex(APP_DEFAULT.red), C_MID = hex(APP_DEFAULT.yellow), C_HI = hex(APP_DEFAULT.blue);
const rgbTmp = new Float64Array(3);
function dirRgb(x: number, y: number): Float64Array {
  const wx = Math.abs(x), wy = Math.abs(y), s = wx + wy + 1e-9;
  const A = x < 0 ? C_L : C_R, B = y >= 0 ? C_F : C_B, focus = Math.min(1, Math.hypot(x, y));
  for (let i = 0; i < 3; i++) rgbTmp[i] = ((A[i] * wx + B[i] * wy) / s) * focus + C_D[i] * (1 - focus);
  return rgbTmp;
}
// theme frequency code shared by radar and lane: 0 = lows (red) … 0.5 = mids (yellow) … 1 = highs (cyan)
const freqTmp = new Float64Array(3);
function freqRgb(t: number): Float64Array {
  const u = clamp(t, 0, 1), [A, B, k] = u < 0.5 ? [C_LO, C_MID, u * 2] : [C_MID, C_HI, (u - 0.5) * 2];
  for (let i = 0; i < 3; i++) freqTmp[i] = A[i] + (B[i] - A[i]) * k;
  return freqTmp;
}
function setPalette(name: string): void {
  palName = name;
  buildLut(PALETTES[name] ?? PALETTES.theme);
  bandColor = [];
  for (let b = 0; b < RADAR_BANDS; b++) { const c = freqRgb(b / (RADAR_BANDS - 1)); bandColor.push(`rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`); }
}
function applyTheme(t: Theme): void {
  markAll();
  T = { ...APP_DEFAULT, ...t };
  const s = document.documentElement.style;
  s.setProperty("--bg", T.bg); s.setProperty("--fg", T.fg); s.setProperty("--dim", T.muted); s.setProperty("--line", T.surface1);
  s.setProperty("--hot", T.accent); s.setProperty("--bad", T.red); s.setProperty("--warn", T.yellow); s.setProperty("--panel", T.surface0);
  s.setProperty("--selbg", T.sel_bg || T.accent); s.setProperty("--selfg", T.sel_fg || T.bg); // the theme's own selection colours
  document.documentElement.style.colorScheme = hex(T.bg).reduce((a, v) => a + v, 0) < 384 ? "dark" : "light";
  C_L = hex(T.blue); C_R = hex(T.magenta); C_F = hex(T.fg); C_B = hex(T.green); C_D = hex(T.muted); C_BG = hex(T.bg);
  C_LO = hex(T.red); C_MID = hex(T.yellow); C_HI = hex(T.cyan || T.blue);
  if (bandColor.length) setPalette(palName);
  const st = (p: number, h: string): Stop => [p, ...hex(h)] as Stop;
  const mx = (p: number, a: string, b: string, t: number): Stop => { const A = hex(a), B = hex(b); return [p, ...A.map((v, i) => v + (B[i] - v) * t)] as Stop; };
  // every heatmap is built from theme roles (viridis stays fixed: it is the colour-blind-safe reference)
  PALETTES.theme = [st(0, T.bg), st(0.22, T.surface2), st(0.42, T.blue), st(0.62, T.accent), st(0.82, T.yellow), st(1, T.fg)];
  PALETTES.flame = [st(0, T.bg), mx(0.16, T.bg, T.red, 0.35), st(0.38, T.red), st(0.58, T.orange), st(0.78, T.yellow), mx(0.9, T.yellow, T.fg, 0.5), st(1, T.fg)];
  PALETTES.magma = [st(0, T.bg), mx(0.25, T.bg, T.magenta, 0.45), st(0.5, T.magenta), st(0.7, T.red), st(0.86, T.orange), st(1, T.yellow)];
  PALETTES.ice = [st(0, T.bg), mx(0.3, T.bg, T.blue, 0.45), st(0.55, T.blue), st(0.8, T.cyan), st(1, T.fg)];
  PALETTES.spectral = [st(0, T.bg), st(0.15, T.surface2), st(0.3, T.blue), st(0.45, T.cyan), st(0.6, T.green), st(0.75, T.yellow), st(0.88, T.orange), st(1, T.red)];
  PALETTES.mono = [st(0, T.bg), st(1, T.fg)];
  setPalette(palName);
  if (ready) layout(true); // new colours: repaint everything once
}

// ---------- DOM ----------
const $ = <E extends HTMLElement>(id: string): E => document.getElementById(id) as E;
const appEl = $<HTMLDivElement>("app"), mainEl = $<HTMLDivElement>("main"), radarWrap = $<HTMLDivElement>("radarWrap");
const laneEl = $<HTMLDivElement>("lane"), laneCv = $<HTMLCanvasElement>("laneCv"), laneR = $<HTMLDivElement>("laneR");
const lTitle = $<HTMLSpanElement>("lTitle"), lArtist = $<HTMLSpanElement>("lArtist"), lNums = $<HTMLSpanElement>("lNums");
// write the DOM only when the content really changed (keeps selections and avoids needless layout)
const setText = (el: HTMLElement, v: string): void => { if (el.textContent !== v) el.textContent = v; };
const lastHtml = new WeakMap<HTMLElement, string>();
const setHtml = (el: HTMLElement, v: string): void => { if (lastHtml.get(el) !== v) { lastHtml.set(el, v); el.innerHTML = v; } };
const spec = $<HTMLCanvasElement>("spec"), specAxis = $<HTMLCanvasElement>("specAxis");
const radar = $<HTMLCanvasElement>("radar"), radarBg = $<HTMLCanvasElement>("radarBg");
const tipEl = $<HTMLDivElement>("tip"), helpEl = $<HTMLDivElement>("help");
const specCtx = spec.getContext("2d", { alpha: false })!;
const radarCtx = radar.getContext("2d")!, laneCtx = laneCv.getContext("2d")!;
type Tile = { id: string; sec: HTMLElement; cv: HTMLCanvasElement; c: CanvasRenderingContext2D; em: HTMLElement; nums: HTMLElement; face: HTMLElement };
const tile = (id: string): Tile => {
  const sec = $(`t-${id}`), cv = sec.querySelector("canvas") as HTMLCanvasElement;
  return { id, sec, cv, c: cv.getContext("2d")!, em: sec.querySelector("h3 em") as HTMLElement,
    nums: sec.querySelector(".nums") as HTMLElement, face: sec.querySelector(".face") as HTMLElement };
};
const tLoud = tile("loud"), tRhythm = tile("rhythm"), tTone = tile("tone"), tBal = tile("bal");
const tStereo = tile("stereo"), tHarm = tile("harm"), tTrack = tile("track"), tChain = tile("chain");
const tFunc = tile("func"), tScale = tile("scale"), tNeck = tile("neck");
const TILES = [tLoud, tRhythm, tTone, tBal, tStereo, tHarm, tTrack, tChain, tFunc, tScale, tNeck];
const TILE: Record<string, Tile> = Object.fromEntries(TILES.map((t) => [t.id, t]));

// ---------- state ----------
let ready = false, dpr = 1, specW = 1, specH = 1;
let gain = Number(store.get("gain") ?? 0) || 0;
let tilt = store.get("tilt") !== "0";
let offsetMs = Number(store.get("offset") ?? 0) || 0;
let tap = new URLSearchParams(location.search).get("tap") || store.get("tap") || "track"; // launcher arg wins
// sources: all (the tap above) · only these apps · all apps but these (app names, lower case; saved with the layouts)
let src: { mode: "all" | "only" | "except"; apps: string[] } = { mode: "all", apps: [] };
const srcQuery = (): string => (src.mode === "all" ? `tap=${encodeURIComponent(tap)}` : `tap=apps&${src.mode}=${encodeURIComponent(src.apps.join(","))}`);
// nerd: 0 = visuals, 1 = numbers, 2 = numbers + visuals (everything)
let paused = false, nerdLvl = clamp(Number(store.get("nerd") ?? 0) || 0, 0, 2), nerd = nerdLvl > 0, full = nerdLvl === 2, helpOn = false;
let S: Stats | null = null;
type X = { load: number; dspMs: number; heard: { M: number; S: number; I: number; TP: number; TPmax: number } | null };
let XS: X = { load: 0, dspMs: 0, heard: null };
let tempo: (TempoView & { t: string }) | null = null, beatWall = NaN, barWall = NaN, barMs = NaN;
let ee: { h: Float32Array; coh: Float32Array; delayMs: number } | null = null;
type Now = { status?: string; trackid?: string; title?: string; artist?: string; album?: string; length?: number; position?: number; at?: number };
let nowP: Now = {}, chain: Record<string, any> | null = null;
const st = { track: "connecting…", heard: "off", tap: "", sink: "", desc: "" };
let gainDb = 0; // volume compensation sent to the worker
// spectrogram history (dB per row + direction per row)
const hDb = new Float32Array(HCOLS * ROWS).fill(-300), hDx = new Int8Array(HCOLS * ROWS), hDy = new Int8Array(HCOLS * ROWS);
let hHead = 0, pending = 0;
let yLo = new Int16Array(0), yHi = new Int16Array(0), yTilt = new Float32Array(0);
// radar
const rX = new Float32Array(RADAR_BANDS), rY = new Float32Array(RADAR_BANDS), rLev = new Float32Array(RADAR_BANDS).fill(-120);
// onset function for the rhythm tile
const odf = new Float32Array(ODF_KEEP);
const LT = new Float32Array(ROWS).fill(-300); // long-term spectrum (pink-flat dB per row)
let odfN = 0;
// loudness history (fed by lane samples, 100 ms each)
const histM = new Float64Array(HIST).fill(-Infinity), histS = new Float64Array(HIST).fill(-Infinity), histP = new Float64Array(HIST).fill(-Infinity);
let hCount = 0;
// track lane (by track position) and the ghost of the last play
let laneN = 0;
let laneM = new Float32Array(0), laneLo = new Float32Array(0), laneMid = new Float32Array(0), laneHi = new Float32Array(0);
let ghost: { m: Float32Array; lo: Float32Array; mid: Float32Array; hi: Float32Array } | null = null;
let trackInfo: { plays: number; last: Record<string, any> | null } = { plays: 0, last: null };
let library: { n: number; fields: Record<string, number[]> } = { n: 0, fields: {} };
// per-track accumulators for the play log
let acc: Record<string, [number, number]> = {};
let listened = 0, playedAt = Date.now(), lastLevelLoud = performance.now();
let fps = 0, fpsN = 0, fpsAt = performance.now();
// The DSP data arrives in steps (stats 10 Hz, radar 60 Hz). The tiles that draw it read these display copies, which
// glide toward the latest values every frame, so a 240 Hz monitor sees motion instead of the same picture repeated.
const LTd = new Float32Array(ROWS).fill(-300), balD = new Float64Array(BAL.length);
const rXd = new Float32Array(RADAR_BANDS), rYd = new Float32Array(RADAR_BANDS), rLevd = new Float32Array(RADAR_BANDS).fill(-120);
const toneD = { slope: NaN, centroid: NaN, rolloff: NaN, cutoff: NaN, side: NaN };
const glide = (cur: number, to: number, k: number): number => (Number.isFinite(cur) && Number.isFinite(to) && cur > -200 && to > -200 ? cur + (to - cur) * k : to);
// glideViews also says which displays are still moving: a step under `eps` (well below a pixel) counts as settled
let glMoved = false;
const gl = (cur: number, to: number, k: number, eps: number): number => {
  const n = glide(cur, to, k);
  if (!(Math.abs(n - cur) <= eps)) glMoved = true; // NaN ↔ number counts as a move
  return n;
};
function glideViews(dt: number): { tone: boolean; bal: boolean; stereo: boolean } {
  const k10 = ease(dt, 0.07), k60 = ease(dt, 0.02);
  glMoved = false;
  for (let r = 0; r < ROWS; r++) LTd[r] = gl(LTd[r], LT[r], k10, 0.05);
  const lt = glMoved; glMoved = false;
  for (let b = 0; b < RADAR_BANDS; b++) { rXd[b] = gl(rXd[b], rX[b], k60, 0.003); rYd[b] = gl(rYd[b], rY[b], k60, 0.003); rLevd[b] = gl(rLevd[b], rLev[b], k60, 0.1); }
  const rad = glMoved; glMoved = false;
  if (!S) return { tone: lt, bal: false, stereo: rad };
  for (let b = 0; b < BAL.length; b++) balD[b] = gl(balD[b], S.bal[b], k10, 0.02);
  const bal = glMoved; glMoved = false;
  toneD.slope = gl(toneD.slope, S.slope, k10, 0.005); toneD.centroid = gl(toneD.centroid, S.centroid, k10, 2);
  toneD.rolloff = gl(toneD.rolloff, S.rolloff, k10, 5); toneD.cutoff = gl(toneD.cutoff, S.cutoff, k10, 5);
  const tone = glMoved; glMoved = false;
  toneD.side = gl(toneD.side, S.side, k10, 0.001);
  return { tone: lt || tone, bal, stereo: rad || glMoved };
}

// ---------- dirty drawing: a canvas redraws only when something it shows changed ----------
// data arrival marks the tiles that read it; glides and clocks (beat grid, bar playhead, live chord) keep marking while
// they move; any input, layout or theme change marks everything; and everything redraws once a second regardless.
const dirty = new Set<string>();
const mark = (...ids: string[]): void => { for (const id of ids) dirty.add(id); };
const CANVASES = ["radar", "loud", "rhythm", "tone", "bal", "stereo", "harm", "func", "scale", "neck", "track", "chain"];
const markAll = (): void => mark(...CANVASES);
for (const ev of ["keydown", "pointerdown", "pointermove", "wheel", "contextmenu"]) addEventListener(ev, markAll, { capture: true, passive: true });

// ---------- worker ----------
const worker = new Worker("/worker.js", { type: "module" });
worker.onmessage = (ev: MessageEvent): void => {
  const m = ev.data;
  if (m.t === "cols") addCols(m.n, m.db, m.dx, m.dy);
  else if (m.t === "radar") { rX.set(m.x); rY.set(m.y); rLev.set(m.lev); mark("radar", "stereo"); }
  else if (m.t === "odf") { for (const v of m.v as Float32Array) odf[odfN++ % ODF_KEEP] = v; mark("rhythm"); }
  else if (m.t === "stats") { S = m.s; XS = m.x; if (m.lt) LT.set(m.lt); onStats(); mark("loud", "rhythm", "tone", "bal", "stereo", "harm", "func", "scale", "neck", "track"); }
  else if (m.t === "lane") onLanes(m.v);
  else if (m.t === "tempo") { mark("rhythm", "neck"); tempo = m; beatWall = fin(m.sinceBeat) ? performance.now() - m.sinceBeat * 1000 + offsetMs : NaN; }
  else if (m.t === "ee") { ee = m; judgeEE(); mark("chain"); }
  else if (m.t === "status") {
    if (m.which === "track") {
      st.track = m.state === "live" ? "live" : m.state;
      if (m.state === "live") { st.tap = m.tap ?? tap; st.sink = m.sink ?? ""; st.desc = m.desc ?? ""; }
    } else st.heard = m.state;
  }
};
worker.postMessage({ t: "start", tap });
if (nerd) worker.postMessage({ t: "heard", on: true });

function addCols(n: number, db: Float32Array, dx: Int8Array, dy: Int8Array): void {
  for (let j = 0; j < n; j++) {
    const o = (hHead % HCOLS) * ROWS;
    hDb.set(db.subarray(j * ROWS, (j + 1) * ROWS), o);
    hDx.set(dx.subarray(j * ROWS, (j + 1) * ROWS), o);
    hDy.set(dy.subarray(j * ROWS, (j + 1) * ROWS), o);
    hHead++;
  }
  pending += n;
}

// ---------- MPRIS + chain (server-sent events) ----------
const trackPos = (): number => {
  if (!fin(nowP.position)) return NaN;
  const p = nowP.position + (nowP.status === "Playing" && fin(nowP.at) ? (Date.now() - nowP.at) / 1000 : 0);
  return fin(nowP.length) && nowP.length > 0 ? clamp(p, 0, nowP.length) : p;
};
const playing = (): boolean => nowP.status === "Playing";
const EMBED = new URLSearchParams(location.search).has("embed");
function connectEvents(): void {
  const es = new EventSource("/events");
  es.addEventListener("now", (e) => { markAll(); try { onNow(JSON.parse((e as MessageEvent).data)); } catch { /* bad json */ } });
  es.addEventListener("chain", (e) => { markAll(); try { chain = JSON.parse((e as MessageEvent).data); onChain(); if (spick) renderSrcPicker(); } catch { /* bad json */ } });
  // embedded (Spotify's tui-hud pane): `vis` is about the standalone window, not this one; Spotify's own
  // page visibility already slows us when it's hidden
  if (!EMBED) es.addEventListener("vis", (e) => { try { setOnScreen(!!JSON.parse((e as MessageEvent).data).on); } catch { /* bad json */ } });
}
let curTrack: Now | null = null;
function onNow(n: Now): void {
  const changed = (n.trackid ?? "") !== (curTrack?.trackid ?? "") && !!n.trackid;
  if (changed) {
    if (curTrack?.trackid && listened >= 30 && S?.heard) logTrack(curTrack);
    curTrack = n;
    worker.postMessage({ t: "reset" });
    acc = {}; listened = 0; playedAt = Date.now();
    laneN = Math.max(1, Math.ceil((n.length || 600) / LANE_RES));
    laneM = new Float32Array(laneN).fill(NaN); laneLo = new Float32Array(laneN).fill(NaN);
    laneMid = new Float32Array(laneN).fill(NaN); laneHi = new Float32Array(laneN).fill(NaN);
    ghost = null; trackInfo = { plays: 0, last: null };
    void fetchTrack(n.trackid!);
  }
  nowP = n;
  onChain(); // play / pause changes whether the volume compensation applies
}
// CHAIN shows only while Easy Effects has an active stack: running, not bypassed, at least one plugin on.
// The server reads that from Easy Effects itself (bypass query, preset, per-plugin bypass); the curve is only the picture.
let eeActive = false;
function setEE(on: boolean): void {
  eeActive = on;
  applyLayout();
}
function judgeEE(): void {
  const on = !!chain?.ee?.active;
  if (on !== eeActive) setEE(on);
}
type AppS = { app: string; node: string; corked: boolean; volumeDb: number | null };
const chainApps = (): AppS[] => (chain?.apps ?? []) as AppS[];
const srcHas = (a: { app: string; node: string }): boolean =>
  src.mode === "all" || (src.mode === "only") === src.apps.some((k) => k === a.app.toLowerCase() || k === a.node.toLowerCase());
// other playing apps mixed into what we measure, besides Spotify
const mixedOthers = (): string[] => chainApps().filter((a) => !a.corked && srcHas(a) && !/spotify/i.test(a.app)).map((a) => a.app);
function restartSource(): void { worker.postMessage({ t: "reset" }); worker.postMessage({ t: "start", q: srcQuery() }); onChain(true); }
function onChain(force = false): void {
  judgeEE();
  const sv = chain?.stream, spot = chainApps().find((a) => /spotify/i.test(a.app));
  // add Spotify's volume back only when it is really what we measure: Spotify playing, included, nothing else mixed in
  const solo = !!sv && !sv.corked && playing() && (!spot || srcHas(spot)) && !mixedOthers().length;
  const want = (src.mode !== "all" || tap === "track") && solo && fin(sv.volumeDb) && fin(sv.volumePct) && sv.volumePct >= 1 ? -sv.volumeDb : 0;
  if (force || Math.abs(want - gainDb) > 0.01) { gainDb = want; worker.postMessage({ t: "gain", db: gainDb }); }
}
async function fetchTrack(id: string): Promise<void> {
  try {
    const r = await (await fetch(`/track?id=${encodeURIComponent(id)}`)).json();
    if (curTrack?.trackid !== id) return;
    trackInfo = { plays: r.plays ?? 0, last: r.last ?? null };
    const l = r.lane;
    if (l && Array.isArray(l.m)) {
      const arr = (a: (number | null)[]): Float32Array => {
        const out = new Float32Array(laneN).fill(NaN), k = (l.res ?? LANE_RES) / LANE_RES;
        a.forEach((v, i) => { const j = Math.floor(i * k); if (j < laneN && v != null) out[j] = v; });
        return out;
      };
      ghost = { m: arr(l.m), lo: arr(l.lo), mid: arr(l.mid), hi: arr(l.hi) };
    }
  } catch { /* server without a db */ }
}
async function fetchLibrary(): Promise<void> {
  try { library = await (await fetch("/library")).json(); } catch { /* keep */ }
}
const accAdd = (k: string, v: number): void => { if (!fin(v)) return; const a = acc[k] ?? [0, 0]; a[0] += v; a[1]++; acc[k] = a; };
const accMean = (k: string): number => { const a = acc[k]; return a && a[1] ? a[0] / a[1] : NaN; };
function summary(n: Now): Record<string, unknown> {
  const s = S!;
  return {
    trackid: n.trackid, title: n.title, artist: n.artist, album: n.album, length: n.length, played_at: playedAt, listened,
    I: s.I, LRA: s.LRA, TP: s.TPmax, SPK: s.SPKmax, Mmax: s.Mmax, Smax: s.Smax, PLR: s.PLR, PSR: accMean("PSR"), DR: s.DR,
    crest: accMean("crest"), bpm: s.bpm, bpmConf: s.bpmConf, swing: s.swing, onsetRate: accMean("onsetRate"), onsetPeak: s.onsetPeak,
    key: s.key, camelot: s.camelot, keyR: s.keyScore, tune: s.tune, centroid: accMean("centroid"), flatness: accMean("flatness"),
    slope: accMean("slope"), cutoff: s.cutoff, side: accMean("side"), corr: accMean("corr"), lowSide: accMean("lowSide"),
    low: accMean("low"), ...Object.fromEntries(BAL.map((_, i) => [`bal${i}`, accMean(`bal${i}`)])), tap, volComp: gainDb,
  };
}
function laneJson(): Record<string, unknown> {
  const r = (a: Float32Array): (number | null)[] => Array.from(a, (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : null));
  return { res: LANE_RES, m: r(laneM), lo: r(laneLo), mid: r(laneMid), hi: r(laneHi) };
}
function logTrack(n: Now): void {
  const body = JSON.stringify({ summary: summary(n), lane: laneJson() });
  fetch("/log", { method: "POST", headers: { "content-type": "application/json" }, body }).then(refreshLibBal, () => {});
}

// ---------- incoming data ----------
let statsAt = performance.now();
function onStats(): void {
  const s = S!;
  statsAt = performance.now();
  if (s.level > -70) lastLevelLoud = performance.now();
  if (s.neck) { barWall = performance.now() - s.neck.sinceBar * 1000 + offsetMs; barMs = s.neck.barS * 1000; }
  if (playing() && s.level > -70) listened += 0.1;
  if (s.heard && s.level > -60) {
    accAdd("PSR", s.PSR); accAdd("crest", s.crest); accAdd("onsetRate", s.onsetRate); accAdd("centroid", s.centroid);
    accAdd("flatness", s.flatness); accAdd("slope", s.slope); accAdd("side", s.side); accAdd("corr", s.corr);
    accAdd("lowSide", s.lowSide); accAdd("low", (s.bal[0] + s.bal[1]) / 2);
    s.bal.forEach((v, i) => accAdd(`bal${i}`, v));
  }
  if (!onScreen) return; // the numbers above keep accumulating; the text catches up when it's seen again
  updateText();
  if (tipVisible) hover(lastMouse);
}
function onLanes(v: Lane[]): void {
  const pos = trackPos();
  v.forEach((l, i) => {
    const hi = hCount++ % HIST;
    histM[hi] = l.m; histS[hi] = l.s; histP[hi] = l.p;
    if (!fin(pos) || !laneN || !playing()) return;
    const b = Math.floor((pos - (v.length - 1 - i) * 0.1) / LANE_RES);
    if (b < 0 || b >= laneN || !(l.m > -70)) return;
    laneM[b] = l.m; laneLo[b] = l.lo; laneMid[b] = l.mid; laneHi[b] = l.hi;
  });
}

// ---------- layout ----------
function fitCanvas(c: HTMLCanvasElement): boolean { // true if the bitmap size changed (which also clears it)
  const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
  if (c.width === w && c.height === h) return false;
  c.width = w; c.height = h;
  return true;
}
const logRow = (f: number, h: number): number => (1 - Math.log(f / FMIN) / LOG_SPAN) * (h - 1);
// the same face as the Spotify theme (~/_dot/spicetify-theme) and the terminal; keep in sync with --font in index.html
const font = (px: number): string => `${px * dpr}px "JetBrainsMono Nerd Font Mono", "JetBrainsMono NFM", "JetBrains Mono", ui-monospace, monospace`;
let lastDpr = 0;
// incremental: a tile reflow must not wipe the spectrogram, the radar trail or the lane
function layout(force = false): void {
  markAll();
  dpr = devicePixelRatio || 1;
  if (dpr !== lastDpr) { lastDpr = dpr; force = true; }
  const h = mainEl.clientHeight;
  if (radarWrap.style.width !== `${h}px`) radarWrap.style.width = `${h}px`;
  const specCh = fitCanvas(spec) || force, axisCh = fitCanvas(specAxis) || force, laneCh = fitCanvas(laneCv) || force;
  for (const t of TILES) fitCanvas(t.cv);
  const R = Math.max(1, Math.round(h * dpr)), radarCh = radar.width !== R || radar.height !== R || force;
  if (radarCh) for (const c of [radar, radarBg]) c.width = c.height = R;
  if (specCh) {
    specW = spec.width; specH = spec.height;
    yLo = new Int16Array(specH); yHi = new Int16Array(specH); yTilt = new Float32Array(specH);
    for (let y = 0; y < specH; y++) { // pixel row → the log rows it covers (row 0 = 20 Hz at the bottom)
      const top = ROWS * (1 - y / specH), bot = ROWS * (1 - (y + 1) / specH);
      yLo[y] = clamp(Math.floor(bot), 0, ROWS - 1); yHi[y] = clamp(Math.ceil(top) - 1, yLo[y], ROWS - 1);
      const fc = FMIN * Math.exp(LOG_SPAN * (1 - (y + 0.5) / specH));
      yTilt[y] = -10 * Math.log10(fc / 1000); // tilt off: per-Hz density (white-flat) instead of pink-flat rows
    }
    redrawSpec();
  }
  if (axisCh) drawSpecAxis();
  if (radarCh) drawRadarBg();
  if (laneCh) drawLane();
}
let layoutQueued = false;
const queueLayout = (): void => { if (layoutQueued) return; layoutQueued = true; requestAnimationFrame(() => { layoutQueued = false; layout(); }); };

// ---------- spectrogram ----------
function paintCols(img: ImageData, firstCol: number, n: number): void {
  const d = img.data, w = img.width, stereo = palName === "stereo";
  for (let j = 0; j < n; j++) {
    const col = firstCol + j, have = col >= 0 && col >= hHead - HCOLS && col < hHead, base = (((col % HCOLS) + HCOLS) % HCOLS) * ROWS;
    for (let y = 0; y < specH; y++) {
      const o = (y * w + j) * 4;
      if (!have) { d[o] = C_BG[0]; d[o + 1] = C_BG[1]; d[o + 2] = C_BG[2]; d[o + 3] = 255; continue; }
      let v = -300, rb = yLo[y];
      for (let r = yLo[y]; r <= yHi[y]; r++) { const x = hDb[base + r]; if (x > v) { v = x; rb = r; } }
      v += (tilt ? 0 : yTilt[y]) + gain;
      const t = clamp((v - SPEC_FLOOR) / SPEC_RANGE, 0, 1);
      if (stereo) {
        const c = dirRgb(hDx[base + rb] / 127, hDy[base + rb] / 127), g = t ** 1.4;
        for (let i = 0; i < 3; i++) d[o + i] = C_BG[i] + (c[i] - C_BG[i]) * g;
      } else {
        const i = ((t * 255) | 0) * 3;
        d[o] = LUT[i]; d[o + 1] = LUT[i + 1]; d[o + 2] = LUT[i + 2];
      }
      d[o + 3] = 255;
    }
  }
}
function redrawSpec(): void {
  const img = specCtx.createImageData(specW, specH);
  paintCols(img, hHead - specW, specW);
  specCtx.putImageData(img, 0, 0);
  pending = 0;
}
function drawSpecNew(): void {
  if (!pending) return;
  if (pending >= specW) { redrawSpec(); return; }
  const n = pending;
  specCtx.drawImage(spec, -n, 0);
  const img = specCtx.createImageData(n, specH);
  paintCols(img, hHead - n, n);
  specCtx.putImageData(img, specW - n, 0);
  pending = 0;
}
function drawSpecAxis(): void {
  const c = specAxis.getContext("2d")!;
  c.clearRect(0, 0, specAxis.width, specAxis.height);
  c.font = font(10); c.textBaseline = "middle";
  const labs: [number, string][] = [[50, "50"], [100, "100"], [200, "200"], [500, "500"], [1000, "1k"], [2000, "2k"], [5000, "5k"], [10000, "10k"]];
  let lastY = -1e9;
  for (const [f, lab] of labs) {
    const y = logRow(f, specAxis.height);
    c.fillStyle = rgba(T.fg, 0.08);
    c.fillRect(0, Math.round(y), specAxis.width, Math.max(1, dpr * 0.5));
    if (Math.abs(y - lastY) < 12 * dpr) continue;
    lastY = y;
    c.fillStyle = rgba(T.bg, 0.7);
    c.fillRect(2 * dpr, y - 6 * dpr, (lab.length * 6.5 + 6) * dpr, 12 * dpr);
    c.fillStyle = rgba(T.fg, 0.85);
    c.fillText(lab, 5 * dpr, y);
  }
}

// ---------- radar ----------
const rOf = (d: number): number => clamp((d - R_FLOOR) / (R_CEIL - R_FLOOR), 0, 1);
function radarGeom(): { S: number; cx: number; cy: number; R: number } {
  const Sz = radar.width, small = Sz < 260 * dpr;
  return { S: Sz, cx: Sz / 2, cy: Sz / 2, R: Sz / 2 - (small ? 16 : 30) * dpr };
}
function drawRadarBg(): void {
  const c = radarBg.getContext("2d")!;
  const { S: Sz, cx, cy, R } = radarGeom(), small = Sz < 260 * dpr;
  c.clearRect(0, 0, Sz, Sz);
  c.lineWidth = dpr; c.font = font(9);
  for (const d of [-54, -42, -30, -18, -6]) {
    c.strokeStyle = T.surface2;
    c.beginPath(); c.arc(cx, cy, rOf(d) * R, 0, 2 * Math.PI); c.stroke();
    if (!small) { c.fillStyle = T.muted; c.fillText(`${d}`, cx + 3 * dpr, cy - rOf(d) * R - 2 * dpr); }
  }
  c.strokeStyle = T.surface1;
  for (let a = 0; a < 8; a++) {
    const t = (a * Math.PI) / 4;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.sin(t) * R, cy - Math.cos(t) * R); c.stroke();
  }
  c.fillStyle = T.subtle; c.textAlign = "center"; c.textBaseline = "middle";
  const off = (small ? 8 : 14) * dpr;
  c.fillText(small ? "FRONT" : "FRONT · mono / in phase", cx, cy - R - off);
  c.fillText(small ? "BACK" : "BACK · out of phase", cx, cy + R + off);
  c.textAlign = "left"; c.fillText("L", 3 * dpr, cy);
  c.textAlign = "right"; c.fillText("R", Sz - 3 * dpr, cy);
}
const bandHz = (b: number): number => FMIN * Math.exp((LOG_SPAN * (b + 0.5)) / RADAR_BANDS);
function radarArc(b: number): { r: number; th: number; spread: number } {
  const { R } = radarGeom(), r = rOf(rLev[b] + gain) * R;
  const th = Math.atan2(rX[b], rY[b]), focus = Math.min(1, Math.hypot(rX[b], rY[b]));
  return { r, th, spread: Math.max(0.05, (1 - focus) * Math.PI) };
}
function drawRadar(dt: number): void {
  const c = radarCtx, stereo = palName === "stereo";
  const { S: Sz, cx, cy } = radarGeom();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = `rgba(0,0,0,${ease(dt, 0.16)})`;
  c.fillRect(0, 0, Sz, Sz);
  c.globalCompositeOperation = "source-over";
  c.lineWidth = Math.max(1.5, Sz / 260) * dpr; c.lineCap = "round"; c.globalAlpha = 0.85;
  for (let b = 0; b < RADAR_BANDS; b++) {
    const { r, th, spread } = radarArc(b);
    if (r < 1) continue;
    if (stereo) { const col = dirRgb(rX[b], rY[b]); c.strokeStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`; }
    else c.strokeStyle = bandColor[b];
    c.beginPath(); c.arc(cx, cy, r, th - Math.PI / 2 - spread, th - Math.PI / 2 + spread); c.stroke();
  }
  c.globalAlpha = 1;
}

// ---------- tile visuals ----------
// one-row gauge: name + current zone word on top, track with zone ticks and a marker below
function gauge(c: CanvasRenderingContext2D, x: number, y: number, w: number, name: string, t: number,
  stops: number[], zones: string[], value: string, alert = false, grad?: [string, string]): void {
  const heard = !!S?.heard, z = stops.findIndex((s) => t < s), zi = z < 0 ? zones.length - 1 : z;
  c.font = font(10); c.textBaseline = "top";
  const right = `${heard ? zones[zi] : "–"}  ${value}`;
  if (c.measureText(name).width + c.measureText(right).width + 8 * dpr < w) { c.textAlign = "left"; c.fillStyle = T.muted; c.fillText(name, x, y); }
  c.textAlign = "right"; c.fillStyle = alert ? BAD() : T.fg; c.fillText(right, x + w, y);
  const ty = y + 18 * dpr, th = 5 * dpr;
  if (grad) { const g = c.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, grad[0]); g.addColorStop(1, grad[1]); c.fillStyle = g; }
  else c.fillStyle = T.surface1;
  c.fillRect(x, ty, w, th);
  c.fillStyle = T.bg;
  for (const s of stops) c.fillRect(x + s * w, ty, Math.max(1, dpr), th);
  if (!heard) return;
  const mx = x + clamp(t, 0, 1) * w;
  c.fillStyle = alert ? BAD() : T.accent;
  c.beginPath(); c.moveTo(mx, ty); c.lineTo(mx - 3 * dpr, ty - 4 * dpr); c.lineTo(mx + 3 * dpr, ty - 4 * dpr); c.fill();
  c.fillRect(mx - dpr, ty - dpr, 2 * dpr, th + 2 * dpr);
}
function tag(c: CanvasRenderingContext2D, txt: string, x: number, y: number, col: string, align: CanvasTextAlign): void {
  const w = c.measureText(txt).width, bx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
  c.fillStyle = rgba(T.bg, 0.8); c.fillRect(bx - 2 * dpr, y - 6 * dpr, w + 4 * dpr, 12 * dpr);
  c.fillStyle = col; c.textAlign = align; c.textBaseline = "middle"; c.fillText(txt, x, y);
}

const LOUD_LO = -42, LOUD_HI = 0;
const histAt = (arr: Float64Array, n: number, i: number): number => arr[(((hCount - n + i) % HIST) + HIST) % HIST];
function drawLoud(): void {
  const { c, cv } = tLoud, W = cv.width, H = cv.height, padY = 3 * dpr;
  c.clearRect(0, 0, W, H);
  const Y = (v: number): number => padY + (1 - (clamp(v, LOUD_LO, LOUD_HI) - LOUD_LO) / (LOUD_HI - LOUD_LO)) * (H - 2 * padY);
  const ok = (v: number): boolean => Number.isFinite(v) && v >= LOUD_LO;
  for (const v of [0, -14, -28, -42]) { c.fillStyle = v === -14 ? rgba(T.accent, 0.35) : T.surface1; c.fillRect(0, Math.round(Y(v)), W, Math.max(1, dpr * 0.75)); }
  const I = S?.I ?? NaN, lo = S?.lraLo ?? NaN, hi = S?.lraHi ?? NaN;
  if (Number.isFinite(lo)) { c.fillStyle = rgba(T.fg, 0.06); c.fillRect(0, Y(hi), W, Y(lo) - Y(hi)); }
  const n = Math.min(HIST, hCount), step = W / (HIST - 1), x0 = W - (n - 1) * step;
  const held = new Float64Array(n); // peak held over 400 ms so it shares the momentary window: gap = punch
  for (let i = 0; i < n; i++) { let p = -Infinity; for (let k = Math.max(0, i - 3); k <= i; k++) p = Math.max(p, histAt(histP, n, k)); held[i] = p; }
  const at = (arr: Float64Array, i: number): number => (arr === histP ? held[i] : histAt(arr, n, i));
  c.fillStyle = rgba(T.accent, 0.16);
  for (let i = 0; i < n;) {
    if (!(ok(at(histP, i)) && ok(at(histM, i)))) { i++; continue; }
    let j = i;
    while (j + 1 < n && ok(at(histP, j + 1)) && ok(at(histM, j + 1))) j++;
    if (j > i) {
      c.beginPath();
      for (let k = i; k <= j; k++) c.lineTo(x0 + k * step, Y(at(histP, k)));
      for (let k = j; k >= i; k--) c.lineTo(x0 + k * step, Y(at(histM, k)));
      c.closePath(); c.fill();
    }
    i = j + 1;
  }
  const line = (arr: Float64Array, col: string, w: number): void => {
    c.beginPath();
    let pen = false;
    for (let i = 0; i < n; i++) {
      const v = at(arr, i);
      if (!ok(v)) { pen = false; continue; }
      if (pen) c.lineTo(x0 + i * step, Y(v)); else c.moveTo(x0 + i * step, Y(v));
      pen = true;
    }
    c.strokeStyle = col; c.lineWidth = w * dpr; c.stroke();
  };
  line(histP, rgba(T.subtle, 0.7), 1); line(histS, T.fg, 1.5); line(histM, T.accent, 1.5);
  if (ok(I)) {
    c.setLineDash([4 * dpr, 3 * dpr]); c.beginPath(); c.moveTo(0, Y(I)); c.lineTo(W, Y(I));
    c.strokeStyle = rgba(T.fg, 0.7); c.lineWidth = dpr; c.stroke(); c.setLineDash([]);
  }
  c.font = font(9);
  tag(c, "0", W - 2 * dpr, Y(0) + 6 * dpr, T.muted, "right");
  tag(c, "−14 stream", W - 2 * dpr, Y(-14) - 6 * dpr, T.muted, "right");
  tag(c, "−28", W - 2 * dpr, Y(-28) - 6 * dpr, T.muted, "right");
  if (ok(I)) tag(c, `I ${I.toFixed(1)}`, 2 * dpr, Y(I) + (Y(I) > H / 2 ? -7 : 7) * dpr, T.fg, "left");

  let lx = 2 * dpr;
  const lv = lab("loud") && n > 0, v = (arr: Float64Array): string => (lv ? ` ${fmt(at(arr, n - 1))}` : ""); // full: the legend carries the live values
  for (const [txt, col] of [[`peak${v(histP)}`, T.subtle], [`M${v(histM)}`, T.accent], [`S${v(histS)}`, T.fg], ["- - I", T.fg], ["▒ LRA", T.muted], ["gap = punch", T.muted]] as [string, string][]) {
    if (lx + c.measureText(txt).width > W - 30 * dpr) break;
    tag(c, txt, lx, 7 * dpr, col, "left");
    lx += c.measureText(txt).width + 8 * dpr;
  }
}

function rhythmGeom(): { s: number; Wg: number; vh: number; gh: number } {
  const { cv } = tRhythm, W = cv.width, H = cv.height, s = Math.min(H, W * 0.38);
  const vh = Math.max(16 * dpr, H * 0.3);
  return { s, Wg: W - s - 6 * dpr, vh, gh: H - vh - 3 * dpr };
}
const bpmX = (b: number, Wg: number): number => ((b - BPM_MIN) / (BPM_MAX - BPM_MIN)) * Wg;
function drawRhythm(now: number): void {
  const { c, cv } = tRhythm, W = cv.width, H = cv.height, { s, Wg, vh, gh } = rhythmGeom();
  c.clearRect(0, 0, W, H);
  const span = Math.round(ORATE * 4), have = Math.min(odfN, ODF_KEEP);
  let mx = 1e-6;
  for (let i = 0; i < Math.min(have, span); i++) mx = Math.max(mx, odf[(odfN - 1 - i) % ODF_KEEP]);
  const cols = Math.max(1, Math.floor(Wg / dpr));
  for (let j = 0; j < cols; j++) { // onset function (spectral flux), last 4 s, newest on the right
    const a = Math.floor((j / cols) * span), b = Math.floor(((j + 1) / cols) * span);
    let v = 0;
    for (let k = a; k < b; k++) { const back = span - 1 - k; if (back < have) v = Math.max(v, odf[(odfN - 1 - back) % ODF_KEEP]); }
    const t = v / mx;
    if (t < 0.02) continue;
    c.fillStyle = rgba(T.accent, 0.3 + 0.7 * t);
    c.fillRect(j * dpr, gh - t * gh, Math.max(1, dpr), t * gh);
  }
  const period = tempo && fin(tempo.period) ? tempo.period * 1000 : NaN;
  if (fin(period) && fin(beatWall)) { // predicted beat grid
    c.fillStyle = rgba(T.fg, 0.3);
    for (let t = beatWall + Math.floor((now - beatWall) / period) * period; t > now - 4000; t -= period) {
      const x = Wg - ((now - t) / 4000) * Wg;
      if (x >= 0 && x <= Wg) c.fillRect(x, 0, Math.max(1, dpr), gh);
    }
  }
  const vy = H - vh;
  c.fillStyle = T.surface0; c.fillRect(0, vy, Wg, vh);
  if (tempo) {
    for (let i = 0; i < NB; i++) {
      const h = tempo.votes[i] * (vh - 9 * dpr);
      if (h < dpr * 0.5) continue;
      const b = BPM_MIN + i;
      c.fillStyle = b === tempo.locked ? T.accent : b === tempo.challenger && tempo.challengeN > 0 ? WARN() : rgba(T.subtle, 0.6);
      c.fillRect(bpmX(b, Wg), vy + vh - 9 * dpr - h, Math.max(1, Wg / NB), h);
    }
    if (fin(tempo.raw)) { c.fillStyle = T.fg; c.fillRect(bpmX(tempo.raw, Wg), vy, Math.max(1, dpr), vh - 9 * dpr); }
  }
  c.font = font(8); c.fillStyle = T.muted; c.textBaseline = "bottom"; c.textAlign = "center";
  for (const b of [80, 120, 160, 200, 240]) c.fillText(`${b}`, bpmX(b, Wg), H);
  const cx = W - s / 2, cy = H / 2, r = s * 0.4; // the pulse: flashes on each predicted beat
  let pulse = 0;
  if (fin(period) && fin(beatWall)) pulse = Math.exp(-(((((now - beatWall) % period) + period) % period) / period) * 6);
  c.beginPath(); c.arc(cx, cy, r, 0, 2 * Math.PI);
  c.fillStyle = pulse > 0 ? rgba(T.accent, 0.1 + 0.85 * pulse) : T.surface0; c.fill();
  c.lineWidth = dpr; c.strokeStyle = T.surface2; c.stroke();
  c.beginPath(); c.arc(cx, cy, r * (0.55 + 0.45 * pulse), 0, 2 * Math.PI);
  c.strokeStyle = rgba(T.fg, 0.25 + 0.5 * pulse); c.stroke();
  c.font = font(Math.max(9, Math.min(15, r / dpr / 1.8))); c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = pulse > 0.5 ? T.bg : T.fg;
  c.fillText(S && fin(S.bpm) ? `${S.bpm}` : "…", cx, cy);
}

// shared frequency axis for the TONE and STEREO plots
const fX = (f: number, W: number): number => (Math.log(f / FMIN) / LOG_SPAN) * W;
function freqTicks(c: CanvasRenderingContext2D, W: number, H: number): void {
  c.font = font(8); c.fillStyle = T.muted; c.textBaseline = "bottom"; c.textAlign = "center";
  for (const [f, l] of [[100, "100"], [1000, "1k"], [10000, "10k"]] as [number, string][]) {
    c.fillStyle = T.surface1; c.fillRect(Math.round(fX(f, W)), 0, Math.max(1, dpr * 0.5), H - 9 * dpr);
    c.fillStyle = T.muted; c.fillText(l, fX(f, W), H);
  }
}
// TONE: the track's long-term spectrum against pink (flat), its tilt, and where centroid / rolloff / bandwidth sit
function toneRef(): number {
  let s = 0, n = 0;
  for (let r = 0; r < ROWS; r++) { const f = FMIN * Math.exp((LOG_SPAN * (r + 0.5)) / ROWS); if (f >= 100 && f <= 10000 && LT[r] > -200) { s += LT[r]; n++; } }
  return n ? s / n : NaN;
}
function toneY(d: number, H: number): number { const top = 12 * dpr, bot = H - 10 * dpr; return (top + bot) / 2 - (clamp(d, -24, 24) / 24) * ((bot - top) / 2); }
function drawTone(): void {
  const { c, cv } = tTone, W = cv.width, H = cv.height, s = S, ref = toneRef();
  c.clearRect(0, 0, W, H);
  freqTicks(c, W, H);
  c.fillStyle = T.surface2; c.fillRect(0, Math.round(toneY(0, H)), W, Math.max(1, dpr)); // pink = flat
  c.fillStyle = T.surface1;
  for (const d of [-12, 12]) c.fillRect(0, Math.round(toneY(d, H)), W, Math.max(1, dpr * 0.5));
  if (!s?.heard || !fin(ref)) return;
  // spectrum
  c.beginPath();
  let pen = false;
  for (let r = 0; r < ROWS; r++) {
    const x = ((r + 0.5) / ROWS) * W, v = LTd[r];
    if (!(v > -200)) { pen = false; continue; }
    const y = toneY(v - ref, H);
    if (pen) c.lineTo(x, y); else c.moveTo(x, y);
    pen = true;
  }
  c.strokeStyle = T.accent; c.lineWidth = 1.5 * dpr; c.stroke();
  c.lineTo(W, H - 10 * dpr); c.lineTo(0, H - 10 * dpr); c.closePath(); c.fillStyle = rgba(T.accent, 0.12); c.fill();
  // tilt (least-squares slope, pink-flat units) through 1 kHz
  if (fin(toneD.slope)) {
    const k = toneD.slope + 3;
    c.setLineDash([4 * dpr, 3 * dpr]); c.beginPath();
    c.moveTo(fX(100, W), toneY(k * Math.log2(0.1), H)); c.lineTo(fX(10000, W), toneY(k * Math.log2(10), H));
    c.strokeStyle = rgba(T.fg, 0.7); c.lineWidth = dpr; c.stroke(); c.setLineDash([]);
  }
  const mark = (f: number, col: string, label: string, row: number): void => {
    if (!fin(f) || f <= FMIN || f >= FMAX) return;
    const x = fX(f, W);
    c.fillStyle = col; c.fillRect(Math.round(x), 11 * dpr, Math.max(1, dpr), H - 21 * dpr);
    c.font = font(8); c.textBaseline = "top"; c.textAlign = x > W - 30 * dpr ? "right" : "left";
    c.fillText(label, x + (x > W - 30 * dpr ? -2 : 2) * dpr, row * dpr);
  };
  const lt = lab("tone"); // full/expanded: markers carry their values
  mark(toneD.centroid, T.accent, lt ? `centroid ${hz(s.centroid)}` : "centroid", 0); // three label rows so neighbours never collide
  mark(toneD.rolloff, T.subtle, lt ? `95% ${hz(s.rolloff)}` : "95%", 9);
  if (s.cutoff < 19500) mark(toneD.cutoff, s.steep ? WARN() : T.muted, `${s.steep ? "wall" : "bw"}${lt ? ` ${hz(s.cutoff)}` : ""}`, lt ? 18 : 0);
  c.font = font(8); c.fillStyle = T.muted; c.textAlign = "left"; c.textBaseline = "top";
  c.fillText(`tilt ${fmt(s.slope)} dB/oct`, 2 * dpr, H - 21 * dpr);
}

const SHORT = ["su", "ba", "mu", "bx", "hk", "pr", "si", "ai"];
function drawBalance(): void {
  const { c, cv } = tBal, W = cv.width, H = cv.height, labH = 12 * dpr;
  c.clearRect(0, 0, W, H);
  const lb = lab("bal"), mid = (H - labH) / 2, half = mid - (lb ? 12 : 2) * dpr, slot = W / BAL.length;
  c.fillStyle = T.surface2; c.fillRect(0, Math.round(mid), W, Math.max(1, dpr));
  c.fillStyle = T.surface1;
  for (const v of [-6, 6]) c.fillRect(0, Math.round(mid - (v / 12) * half), W, Math.max(1, dpr * 0.5));
  c.font = font(9); c.textAlign = "center"; c.textBaseline = "bottom";
  const lib = libBal();
  BAL.forEach(([name], b) => {
    const dev = S?.heard ? S.bal[b] : 0, a = Math.abs(dev);
    const col = a > 9 ? BAD() : a > 6 ? WARN() : rgba(T.subtle, 0.75);
    const dv = S?.heard ? balD[b] : 0, h = (clamp(dv, -12, 12) / 12) * half, x = b * slot + slot * 0.22, w = slot * 0.56;
    c.fillStyle = col; c.fillRect(x, dv >= 0 ? mid - h : mid, w, Math.abs(h));
    if (lb && S?.heard && (slot >= 26 * dpr || a >= 3)) { // the band's value on its bar (narrow tile: notable bands only)
      c.fillStyle = a > 6 ? col : T.fg; c.textBaseline = dv >= 0 ? "bottom" : "top";
      c.fillText(slot >= 26 * dpr ? sgn(dev) : sgn(dev, 0), b * slot + slot / 2, dv >= 0 ? mid - Math.abs(h) - dpr : mid + Math.abs(h) + dpr);
      c.textBaseline = "bottom";
    }
    if (lib && fin(lib[b])) { // your library's median for this band
      c.fillStyle = T.fg; c.fillRect(x - 2 * dpr, mid - (clamp(lib[b], -12, 12) / 12) * half, w + 4 * dpr, Math.max(1, dpr));
    }
    c.fillStyle = a > 6 ? col : T.muted;
    c.fillText(slot < name.length * 6 * dpr + 4 * dpr ? SHORT[b] : name, b * slot + slot / 2, H);
  });
}
let libBalCache: { n: number; v: number[] | null } = { n: -1, v: null };
function libBal(): number[] | null { return libBalCache.n === library.n ? libBalCache.v : null; }

// STEREO: how wide each frequency band is (side share), coloured by where it pans; lows should stay mono
const stY = (v: number, H: number): number => { const top = 2 * dpr, bot = H - 10 * dpr; return bot - (clamp(v, 0, 0.6) / 0.6) * (bot - top); };
function drawStereo(): void {
  const { c, cv } = tStereo, W = cv.width, H = cv.height, bot = H - 10 * dpr;
  c.clearRect(0, 0, W, H);
  c.fillStyle = rgba(T.fg, 0.05); c.fillRect(0, 0, fX(120, W), bot); // keep-mono zone
  freqTicks(c, W, H);
  c.font = font(8); c.textBaseline = "middle";
  for (const [v, l] of [[0.15, "narrow"], [0.3, "wide"], [0.5, "very wide"]] as [number, string][]) {
    c.fillStyle = T.surface1; c.fillRect(0, Math.round(stY(v, H)), W, Math.max(1, dpr * 0.5));
    c.fillStyle = T.muted; c.textAlign = "right"; c.fillText(l, W - 2 * dpr, stY(v, H) - 5 * dpr);
  }
  c.textAlign = "left"; c.fillText("mono", 2 * dpr, 7 * dpr);
  if (!S?.heard) return;
  const bw = W / RADAR_BANDS;
  for (let b = 0; b < RADAR_BANDS; b++) {
    const lev = clamp((rLevd[b] + gain - R_FLOOR) / (R_CEIL - R_FLOOR), 0, 1);
    if (lev <= 0) continue;
    const side = (1 - rYd[b]) / 2, col = dirRgb(rXd[b], Math.max(0.2, rYd[b]));
    const y = stY(side, H);
    c.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${0.25 + 0.75 * lev})`;
    c.fillRect(b * bw, y, Math.max(1, bw - dpr), Math.max(dpr, bot - y));
  }
  const y = stY(fin(toneD.side) ? toneD.side : S.side, H); // whole-mix side share
  c.fillStyle = T.accent; c.fillRect(0, Math.round(y), W, Math.max(1, dpr));
  if (lab("stereo")) { c.font = font(9); tag(c, `side ${fmt(S.side * 100, 0)}%`, fX(130, W) + 4 * dpr, y - 7 * dpr, T.accent, "left"); }
}

const FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
function harmGeom(): { cx: number; cy: number; R: number; r0: number; size: number } {
  const W = tHarm.cv.width, H = tHarm.cv.height, size = Math.min(W, H), R = size / 2 - 2 * dpr;
  return { cx: W / 2, cy: H / 2, R, r0: R * 0.56, size };
}
function drawHarmony(): void {
  const { c, cv } = tHarm, { cx, cy, R, r0, size } = harmGeom(), s = S, heard = !!s?.heard;
  c.clearRect(0, 0, cv.width, cv.height);
  FIFTHS.forEach((pc, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 6, a0 = a - Math.PI / 12, a1 = a + Math.PI / 12;
    c.beginPath(); c.arc(cx, cy, R, a0, a1); c.arc(cx, cy, r0, a1, a0, true); c.closePath();
    c.fillStyle = T.surface0; c.fill();
    if (heard) { c.fillStyle = rgba(T.accent, s!.chroma[pc] * 0.85); c.fill(); }
    c.lineWidth = 1.5 * dpr; c.strokeStyle = T.bg; c.stroke();
    if (heard && s!.chordScore > 0.6 && s!.chordTones.includes(pc)) { c.strokeStyle = T.fg; c.stroke(); }
    const rm = (R + r0) / 2;
    c.font = font(size < 90 * dpr ? 7 : 9); c.textAlign = "center"; c.textBaseline = "middle";
    c.fillStyle = heard && s!.chroma[pc] > 0.6 ? T.bg : T.muted;
    c.fillText(NOTES[pc], cx + Math.cos(a) * rm, cy + Math.sin(a) * rm);
    if (heard && s!.keyScore > 0.5 && pc === s!.keyRoot) { // key root marker (fg: red is reserved for problems)
      c.fillStyle = T.fg;
      c.beginPath(); c.arc(cx + Math.cos(a) * (R + 0.5 * dpr), cy + Math.sin(a) * (R + 0.5 * dpr), 2.5 * dpr, 0, 2 * Math.PI); c.fill();
    }
  });
  c.font = font(size < 90 * dpr ? 10 : 13); c.fillStyle = T.fg; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(heard && s!.chordScore > 0.6 && s!.level > -60 ? s!.chord : "–", cx, cy);
}

// track radar: 6 axes as percentiles of your own play log
type Axis = { name: string; field: string; v: number; lo: number; hi: number; unit: string };
function axes(): Axis[] {
  const s = S;
  return [
    { name: "LOUD", field: "I", v: s?.I ?? NaN, lo: -30, hi: -5, unit: "LUFS" },
    { name: "PUNCH", field: "PLR", v: s?.PLR ?? NaN, lo: 4, hi: 20, unit: "PLR dB" },
    { name: "DENSE", field: "onsetRate", v: accMean("onsetRate"), lo: 0, hi: 10, unit: "onsets/s" },
    { name: "WIDE", field: "side", v: accMean("side"), lo: 0, hi: 0.5, unit: "side" },
    { name: "BRIGHT", field: "centroid", v: accMean("centroid"), lo: 500, hi: 5000, unit: "Hz" },
    { name: "LOW", field: "low", v: accMean("low"), lo: -6, hi: 6, unit: "dB vs pink" },
  ];
}
function pct(field: string, v: number): number {
  const a = library.fields?.[field];
  if (!a || a.length < 5 || !fin(v)) return NaN;
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; }
  return lo / a.length;
}
const axisT = (a: Axis): number => {
  const p = pct(a.field, a.v);
  if (fin(p)) return p;
  return a.field === "centroid" ? clamp(Math.log(a.v / a.lo) / Math.log(a.hi / a.lo), 0, 1) : clamp((a.v - a.lo) / (a.hi - a.lo), 0, 1);
};
function trackGeom(): { cx: number; cy: number; R: number } {
  const W = tTrack.cv.width, H = tTrack.cv.height;
  return { cx: W / 2, cy: H / 2, R: Math.min(W / 2 - (W < 170 * dpr ? 20 : 40) * dpr, H / 2 - 12 * dpr) }; // narrow: 3-letter labels
}
function drawTrack(): void {
  const { c, cv } = tTrack, W = cv.width, H = cv.height, { cx, cy, R } = trackGeom(), ax = axes();
  c.clearRect(0, 0, W, H);
  if (R < 6) return;
  const pt = (i: number, t: number): [number, number] => { const a = -Math.PI / 2 + (i * Math.PI) / 3; return [cx + Math.cos(a) * R * t, cy + Math.sin(a) * R * t]; };
  c.lineWidth = dpr; c.strokeStyle = T.surface2;
  for (const t of [0.5, 1]) { c.beginPath(); for (let i = 0; i <= 6; i++) { const [x, y] = pt(i % 6, t); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
  if (S?.heard) {
    c.beginPath();
    ax.forEach((a, i) => { const [x, y] = pt(i, Math.max(0.04, axisT(a))); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
    c.closePath(); c.fillStyle = rgba(T.accent, 0.35); c.fill(); c.strokeStyle = T.accent; c.stroke();
  }
  c.font = font(9); c.textBaseline = "middle";
  ax.forEach((a, i) => { // vertex label carries the percentile against your log
    const [x, y] = pt(i, 1.16), p = pct(a.field, a.v);
    c.textAlign = x < cx - 2 ? "right" : x > cx + 2 ? "left" : "center";
    c.fillStyle = T.muted; c.fillText(W < 170 * dpr ? a.name.slice(0, 3) : a.name, x, y - (fin(p) ? 5 * dpr : 0));
    if (fin(p)) { c.fillStyle = T.accent; c.fillText(`${Math.round(p * 100)}%`, x, y + 5 * dpr); }
  });
}

// Easy Effects transfer curve (heard / track), coherence as opacity
function chainGeom(): { W: number; H: number; Y: (d: number) => number; X: (f: number) => number } {
  const W = tChain.cv.width, H = tChain.cv.height;
  return { W, H, Y: (d: number) => H / 2 - (clamp(d, -12, 12) / 12) * (H / 2 - 2 * dpr), X: (f: number) => (Math.log(f / FMIN) / LOG_SPAN) * W };
}
function drawChain(): void {
  const { c } = tChain, { W, H, Y, X } = chainGeom();
  c.clearRect(0, 0, W, H);
  c.fillStyle = T.surface1;
  for (const d of [-6, 6]) c.fillRect(0, Math.round(Y(d)), W, Math.max(1, dpr * 0.5));
  c.fillStyle = T.surface2; c.fillRect(0, Math.round(Y(0)), W, Math.max(1, dpr));
  for (const f of [100, 1000, 10000]) { c.fillStyle = T.surface1; c.fillRect(Math.round(X(f)), 0, Math.max(1, dpr * 0.5), H); }
  c.font = font(8); c.fillStyle = T.muted; c.textAlign = "left"; c.textBaseline = "top";
  c.fillText("+12", 2 * dpr, 1 * dpr);
  if (!ee) { c.fillText(nerd ? (tap === "track" ? "measuring Easy Effects…" : "switch to the track tap (a)") : "", 2 * dpr, H / 2 + 4 * dpr); return; }
  c.lineWidth = 1.5 * dpr;
  for (let i = 0; i + 1 < XF_BANDS; i++) {
    const h0 = ee.h[i], h1 = ee.h[i + 1];
    if (!fin(h0) || !fin(h1)) continue;
    const f0 = FMIN * Math.exp((LOG_SPAN * (i + 0.5)) / XF_BANDS), f1 = FMIN * Math.exp((LOG_SPAN * (i + 1.5)) / XF_BANDS);
    c.strokeStyle = rgba(T.accent, clamp(Math.min(ee.coh[i], ee.coh[i + 1]), 0.15, 1));
    c.beginPath(); c.moveTo(X(f0), Y(h0)); c.lineTo(X(f1), Y(h1)); c.stroke();
  }
  let bi = -1, bv = 0; // the biggest coherent boost/cut, labelled on the curve
  for (let i = 0; i < XF_BANDS; i++) if (ee.coh[i] > 0.8 && fin(ee.h[i]) && Math.abs(ee.h[i]) > Math.abs(bv)) { bv = ee.h[i]; bi = i; }
  if (bi >= 0 && Math.abs(bv) >= 0.5) {
    const f = FMIN * Math.exp((LOG_SPAN * (bi + 0.5)) / XF_BANDS);
    c.font = font(9); tag(c, `${sgn(bv)} dB @ ${hz(f)}`, clamp(X(f), 34 * dpr, W - 34 * dpr), Y(bv) + (bv > 0 ? 9 : -9) * dpr, T.accent, "center");
  }
}

// ---------- track lane ----------
function drawLane(): void {
  const W = laneCv.width, H = laneCv.height;
  laneCtx.clearRect(0, 0, W, H);
  const len = nowP.length ?? 0;
  if (!len || !laneN || W < 2) return;
  const img = laneCtx.createImageData(W, H), d = img.data, pos = trackPos(), mid = H / 2;
  for (let x = 0; x < W; x++) {
    const b = Math.min(laneN - 1, Math.floor((x / W) * laneN));
    let m = laneM[b], lo = laneLo[b], mi = laneMid[b], hi = laneHi[b], alpha = (b * LANE_RES) < pos ? 0.8 : 0.45;
    if (!Number.isFinite(m) && ghost && Number.isFinite(ghost.m[b])) { m = ghost.m[b]; lo = ghost.lo[b]; mi = ghost.mid[b]; hi = ghost.hi[b]; alpha = 0.22; }
    if (!Number.isFinite(m)) continue;
    const half = Math.max(1, (clamp((m + 40) / 35, 0.05, 1) * (H - 2)) / 2);
    // low / mid / high mix (highs carry less power, so they get a head start)
    const top = Math.max(lo, mi + 4, hi + 12), wl = 10 ** ((lo - top) / 12), wm = 10 ** ((mi + 4 - top) / 12), wh = 10 ** ((hi + 12 - top) / 12), ws = wl + wm + wh || 1;
    const r = (C_LO[0] * wl + C_MID[0] * wm + C_HI[0] * wh) / ws, g = (C_LO[1] * wl + C_MID[1] * wm + C_HI[1] * wh) / ws, bl = (C_LO[2] * wl + C_MID[2] * wm + C_HI[2] * wh) / ws;
    for (let y = Math.floor(mid - half); y <= Math.ceil(mid + half); y++) {
      if (y < 0 || y >= H) continue;
      const o = (y * W + x) * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = bl; d[o + 3] = 255 * alpha;
    }
  }
  laneCtx.putImageData(img, 0, 0);
  if (fin(pos)) { laneCtx.fillStyle = T.accent; laneCtx.fillRect(Math.round((pos / len) * W) - dpr, 0, 2 * dpr, H); }
}

// felt double time: the eighth-note level (2× the beat) nearly as strong as the beat (hot jazz, tango, samba, two-step)
function feels2x(): number {
  if (!tempo || !fin(tempo.locked)) return NaN;
  const d = tempo.locked * 2;
  return d <= BPM_MAX && tempo.votes[d - BPM_MIN] >= 0.75 ? d : NaN;
}

// ---------- words (the vocabulary) ----------
function word(v: number, steps: [number, string][], last: string): string {
  for (const [lim, w] of steps) if (v < lim) return w;
  return last;
}
const plrWord = (plr: number): string => word(plr, [[8, "crushed"], [11, "loud master"], [15, "dynamic"]], "very dynamic");
const tempoWord = (bpm: number): string => word(bpm, [[90, "slow · downtempo / half-time"], [115, "mid · hip-hop, pop"],
  [130, "house / techno"], [145, "trance · dubstep 140"], [165, "footwork 160"], [185, "drum & bass 170–175"], [215, "hardcore · J-core"]], "speedcore");
const brightWord = (c: number): string => word(c, [[700, "dark"], [1400, "warm"], [2800, "balanced"], [4500, "bright"]], "thin");
const textureWord = (f: number): string => word(f, [[0.02, "tonal"], [0.08, "mostly tonal"], [0.2, "textured"]], "noisy");
const widthWord = (s: number): string => word(s, [[0.04, "mono"], [0.15, "narrow"], [0.3, "wide"], [0.5, "very wide"]], "phasey");

// ---------- text: lane, headers, footers, numeric faces (10 Hz) ----------
const setTile = (t: Tile, em: string, nums: string, level: 0 | 1 | 2 = 0): void => {
  t.em.textContent = em; t.nums.innerHTML = nums;
  t.sec.classList.toggle("warn", level === 1); t.sec.classList.toggle("alert", level === 2);
};
function updateText(): void {
  const s = S!, heard = s.heard;
  // lane
  const n = nowP;
  const bits = heard ? ` &nbsp;<i>I</i> ${fmt(s.I)} <i>TP</i> ${fmt(s.TPmax)} <i>LRA</i> ${fmt(s.LRA)} <i>PLR</i> ${fmt(s.PLR)}` +
    `${fin(s.bpm) ? ` <i>·</i> ${s.bpm}${fin(feels2x()) ? `<i>→</i>${feels2x()}` : ""} <i>BPM</i>` : ""}${s.key && s.keyScore > 0.5 ? ` <i>·</i> ${s.key.replace(" major", " maj").replace(" minor", " min")} ${s.camelot}` : ""}` : "";
  const clip = s.clips ? ` <span class="clip">clips ${s.clips}</span>` : "";
  // title and artist only change with the track: their text nodes stay put, so a selection survives the 10 Hz refresh
  setText(lTitle, n.title || "audio-hud");
  setText(lArtist, n.title ? ` — ${n.artist ?? ""}` : "");
  setHtml(lNums, bits + clip);
  const tapTxt = st.track !== "live" ? st.track : src.mode === "only" ? `only ${src.apps.join("+")}` : src.mode === "except" ? `all − ${src.apps.join(", ")}`
    : st.tap === "track" ? "pre-EE" : st.tap === "heard" ? "post-EE" : st.tap;
  const q = chain?.graph;
  laneR.innerHTML = `${fin(trackPos()) && n.length ? `${mmss(trackPos())}/${mmss(n.length)} <i>·</i> ` : ""}${esc(tapTxt)}` +
    `${gainDb ? ` ${sgn(gainDb)}<i>dB</i>` : ""}${paused ? " <i>·</i> PAUSED" : ""}` +
    (mixedOthers().length && chainApps().some((a) => /spotify/i.test(a.app) && !a.corked && srcHas(a)) ? ` <span class="clip">+${esc(mixedOthers().join(","))}</span>` : "") +
    // CHAIN hidden: say why (EE off / bypassed / empty / all bypassed) and keep the PipeWire facts that matter
    (nerd && !eeActive && chain ? ` <i>· EE</i> ${esc(String(chain.ee?.state ?? "off"))}` +
      (q ? ` <i>· q</i>${q.quantum}${q.quantum !== q.defaultQuantum ? `<span class="clip">≠${q.defaultQuantum}</span>` : ""} <i>xruns</i> ${chain.sink?.xruns ?? 0}` : "") : "");

  // loudness
  const tpBad = s.TPmax > 0, crushed = s.PLR < 8;
  setTile(tLoud, s.clips ? "clipping!" : tpBad ? "over 0 dBTP" : fin(s.PLR) ? plrWord(s.PLR) : "",
    `<i>M</i> ${fmt(s.M)} <i>S</i> ${fmt(s.S)} <i>I</i> ${fmt(s.I)} <i>LRA</i> ${fmt(s.LRA)} <i>TP</i> ${fmt(s.TPmax)}` +
    (fin(s.I) ? ` <i>stream</i> ${s.I > -14 ? "↓" : "↑"}${fmt(Math.abs(s.I + 14))}` : ""), s.clips || tpBad ? 2 : crushed ? 1 : 0);
  // rhythm
  const locked = fin(s.bpm);
  const state = !locked ? "<i>listening…</i>" : s.challengeN > 0 ? `<i>holding · ${s.challenger}?</i>` : fin(feels2x()) ? `<i>locked · feels</i> ${feels2x()}` : "<i>locked</i>";
  setTile(tRhythm, locked ? tempoWord(s.bpm) : "", `${locked ? `${s.bpm} <i>BPM</i> ` : ""}${state} <i>raw</i> ${fmt(s.bpmRaw)}`);
  // tone
  setTile(tTone, heard ? `${brightWord(s.centroid)} · ${textureWord(s.flatness)}` : "",
    `${fmt(s.centroid, 0)}<i>Hz · roll</i> ${hz(s.rolloff)} <i>· flat</i> ${fmt(s.flatness, 3)}`);
  // balance
  const hot = BAL.map(([name, , , w1, w0], b) => ({ name, d: s.bal[b], w: s.bal[b] > 6 ? w1 : s.bal[b] < -6 ? w0 : "" }));
  const words = heard ? hot.filter((h) => h.w).map((h) => h.w) : [];
  const worst = Math.max(...s.bal.map(Math.abs));
  const hotNums = hot.filter((h) => Math.abs(h.d) > 3).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
  setTile(tBal, heard ? words.join(" · ") || "even" : "",
    heard ? (hotNums.length ? hotNums.map((h) => `<i>${h.name}</i> ${sgn(h.d)}`).join(" <i>·</i> ") : "<i>within ±3 dB of pink</i>") : "",
    heard ? (worst > 9 ? 2 : worst > 6 ? 1 : 0) : 0);
  // stereo
  setTile(tStereo, heard ? widthWord(s.side) : "",
    `<i>side</i> ${fmt(s.side * 100, 0)}% <i>· corr</i> ${sgn(s.corr, 2)} <i>· &lt;120</i> ${fmt(s.lowSide * 100, 0)}%`,
    heard && (s.monoLoss > 3 || s.side > 0.5) ? 2 : heard && s.monoLoss > 1.5 ? 1 : 0);
  // harmony
  const keyOk = s.keyScore > 0.5;
  setTile(tHarm, keyOk ? `${s.key} · ${s.camelot}` : "",
    `<i>chord</i> ${s.chordScore > 0.6 && s.level > -60 ? s.chord : "–"} <i>· r</i> ${fmt(s.keyScore, 2)} <i>· tune</i> ${sgn(s.tune, 0)}¢`);
  // track + chain
  const ax = axes(), libOk = library.n >= 5;
  setTile(tTrack, trackInfo.plays ? `play ${trackInfo.plays + 1}` : n.trackid ? "first play" : "", `<i>library</i> ${library.n} <i>tracks${libOk ? "" : " (radar uses fixed ranges until 5)"}</i>`);
  const eeD = XS.heard && fin(XS.heard.I) && fin(s.I) ? XS.heard.I - (s.I - gainDb) : NaN;
  setTile(tFunc, s.prog ? (s.prog.unnamed ? `loop ${s.prog.romans}` : (s.prog.approx ? "≈ " : "") + (s.prog.jp || s.prog.name)) : s.roman ? `${s.roman} · ${s.func}` : "",
    s.roman ? `${esc(s.chord)} <i>=</i> ${s.roman} <i>·</i> ${s.func}${s.prog && !s.prog.unnamed ? ` <i>·</i> ${esc(s.prog.name)}` : ""}` : "<i>listening for chords in a key…</i>");
  const md = s.mode;
  setTile(tScale, md ? `${NOTES[s.keyRoot]} ${md.name}` : "", md ? `${md.char ? `<b>${md.char}</b>` : "<i>no colour note</i>"} <i>· tonic</i> ${NOTES[s.keyRoot]}` : "<i>needs a key</i>");
  const nk = s.neck;
  setTile(tNeck, nk?.groove ?? "", nk ? ["low", "mid", "high"].map((b, i) => `<i>${b}</i> ${esc(nk.names[i] || nk.euclid[i] || `${nk.active[i].length} hits`)}`).join(" ") : "<i>needs a tempo lock</i>");
  setTile(tChain, chain?.ee?.active ? `${chain.ee.preset ?? "EE"}${fin(eeD) ? ` ${sgn(eeD)} LU` : ""}` : `EE ${chain?.ee?.state ?? "off"}`,
    `<i>dsp</i> ${fmt(XS.dspMs, 2)}<i>ms/hop</i> ${fmt(XS.load * 100, 1)}<i>%</i> <i>fps</i> ${fps}`);

  const faces: [Tile, Cell[]][] = [[tLoud, faceLoud(s)], [tRhythm, faceRhythm(s)], [tTone, faceTone(s)], [tBal, faceBal(s)],
    [tStereo, faceStereo(s)], [tHarm, faceHarm(s)], [tTrack, faceTrack(ax)], [tChain, faceChain(s, eeD)],
    [tFunc, faceFunc(s)], [tScale, faceScale(s)], [tNeck, faceNeck(s)]];
  for (const [t, cells] of faces) layoutFace(t, cells);
}

// ---------- numeric faces: cells with a priority, arranged per tile ----------
// p: 0 = printed on the picture (listed only while the picture is hidden), 1 = headline, 2 = detail, 3 = deep
type Cell = { h: string; p: number };
const C = (k: string, v: string, u = "", p = 2): Cell => ({ h: `<i>${k}</i> ${v}${u ? `<i> ${u}</i>` : ""}`, p });
const Fl = (h: string, p = 1): Cell => ({ h, p });
const vlen = (html: string): number => html.replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "x").length;
const short = (k: string): string => k.replace(" major", " maj").replace(" minor", " min");
const ck = (k: string): string => k.replace(" major", "").replace(" minor", "m"); // chord-style: F# minor → F#m
function faceLoud(s: Stats): Cell[] {
  const h = XS.heard;
  return [
    C("M", fmt(s.M), "LUFS", 0), C("S", fmt(s.S), "", 0), C("I", fmt(s.I), "", 0),
    C("TP max", s.TPmax > 0 ? `<u>${fmt(s.TPmax)}</u>` : fmt(s.TPmax), "dBTP", 1), C("PLR", fmt(s.PLR), "", 1), C("LRA", fmt(s.LRA), "LU", 1),
    C("PSR", fmt(s.PSR), "", 2), C("DR", fin(s.DR) ? String(Math.round(s.DR)) : "–", "", 2), C("crest", fmt(s.crest), "", 2),
    gainDb ? C("comp", sgn(gainDb), "dB", 2) : C("comp", "none", "", 3),
    C("heard I", h ? fmt(h.I) : "–", "", h ? 2 : 3), C("heard M", h ? fmt(h.M) : "–", "", 3),
    C("M max", fmt(s.Mmax), "", 3), C("S max", fmt(s.Smax), "", 3), C("range", `${fmt(s.lraLo)}…${fmt(s.lraHi)}`, "", 3),
    C("TP", fmt(s.TP), "", 3), C("SPK max", fmt(s.SPKmax), "", 3), C("hits", `${Math.round(s.hits)}/s`, "", 3),
    C("overs", s.overs ? `<u>${s.overs}</u>` : "0", "", s.overs ? 1 : 3), C("clips", s.clips ? `<u>${s.clips}</u>` : "0", "", s.clips ? 1 : 3),
  ];
}
function faceRhythm(s: Stats): Cell[] {
  const t = tempo, locked = fin(s.bpm);
  const beatIn = fin(beatWall) && t && fin(t.period) ? ((((beatWall - performance.now()) % (t.period * 1000)) + t.period * 1000) % (t.period * 1000)) / 1000 : NaN;
  const top = t ? [...t.votes.keys()].sort((a, b) => t.votes[b] - t.votes[a]).slice(0, 2) : [];
  return [
    C("BPM", locked ? `<b>${s.bpm}</b>` : "…", "", 0),
    Fl(locked ? (s.challengeN > 0 ? `<s>holding ${s.challenger}?</s>` : "<b>locked</b>") : "<i>listening</i>", 1),
    C("conf", fmt(s.bpmConf, 2), "", 1), C("feels", fin(feels2x()) ? `<b>${feels2x()}</b>` : "1×", "", 1), C("raw", fmt(s.bpmRaw), "", 2),
    C("swing", fin(s.swing) ? `${s.swing.toFixed(0)}%` : "–", "", 2), C("meter", `${s.meter}/4`, "", 2),
    C("onsets", fmt(s.onsetRate), "/s", 2), C("peak", String(s.onsetPeak), "/s", 3), C("±", fmt(s.stability, 2), "", 3),
    C("½/2×", locked ? `${s.bpm / 2 >= BPM_MIN ? (s.bpm / 2).toFixed(0) : "–"}/${s.bpm * 2 <= BPM_MAX ? s.bpm * 2 : "–"}` : "–", "", 3),
    C("period", fin(t?.period ?? NaN) ? (t!.period * 1000).toFixed(0) : "–", "ms", 3), C("next", fin(beatIn) ? beatIn.toFixed(2) : "–", "s", 3),
    C("offset", sgn(offsetMs, 0), "ms", 3),
    ...[0, 1].map((k) => C("vote", top[k] != null && t!.votes[top[k]] > 0.05 ? `${BPM_MIN + top[k]}` : "–", top[k] != null ? t!.votes[top[k]].toFixed(2) : "", 3)),
  ];
}
function faceTone(s: Stats): Cell[] {
  const marked = s.cutoff < 19500; // drawn as a marker on the plot
  return [
    C("flatness", fmt(s.flatness, 3), "", 1),
    C("centroid", fmt(s.centroid, 0), "Hz", 0), C("rolloff95", hz(s.rolloff), "Hz", 0), C("tilt", fmt(s.slope), "dB/oct", 0),
    C("bandwidth", hz(s.cutoff), s.steep && s.cutoff < 21000 ? "<s>wall</s>" : "Hz", marked ? 0 : 1),
    C("bass", s.bass || "–", fin(s.bassHz) ? `${s.bassHz.toFixed(0)} Hz` : "", 2),
  ];
}
function faceBal(s: Stats): Cell[] {
  const lib = libBal();
  return BAL.map(([name], b) => {
    const d = s.bal[b], a = Math.abs(d), v = sgn(d);
    return C(name, a > 9 ? `<u>${v}</u>` : a > 6 ? `<s>${v}</s>` : v, lib && fin(lib[b]) ? `/${sgn(lib[b], 0)}` : "", 0); // values sit on the bars
  });
}
function faceStereo(s: Stats): Cell[] {
  return [
    C("side", `${fmt(s.side * 100, 0)}%`, "", 0), C("corr", sgn(s.corr, 2), "", 1), C("mono loss", fmt(s.monoLoss), "dB", 1),
    Fl(s.lowSide < 0.05 ? "<b>mono bass ✓</b>" : "<s>wide bass</s>", 1), C("L/R", sgn(s.lr), "dB", 2),
    ...s.widthBands.map((v, i) => C(WIDTH_BANDS[i][0], `${fmt(v * 100, 0)}%`, "", 3)),
  ];
}
function faceHarm(s: Stats): Cell[] {
  return [
    C("key", s.key ? `<b>${short(s.key)}</b>` : "–", "", 1), C("camelot", s.camelot || "–", "", 1), C("tune", sgn(s.tune, 0), "¢", 1),
    C("chord", s.chordScore > 0.6 ? s.chord : "–", "", 0), C("r", fmt(s.keyScore, 2), "", 2), C("rel", s.relKey ? ck(s.relKey) : "–", "", 2),
    C("prev", s.chords.slice(-3, -1).reverse().join(" ") || "–", "", 2), C("bass", s.bass || "–", "", 2),
    ...[1, 2].map((i) => { const k = s.keyTop[i]; return C("alt", k ? ck(k[0]) : "–", k ? k[1].toFixed(2).replace(/^0/, "") : "", 3); }),
    C("A4", fmt(s.a4), "Hz", 3),
  ];
}
const AXIS_U: Record<string, string> = { I: "LUFS", PLR: "dB", onsetRate: "/s", side: "", centroid: "Hz", low: "dB" };
function faceTrack(ax: Axis[]): Cell[] {
  const last = trackInfo.last;
  return [ // percentiles are printed on the hexagon; the cells carry the raw values
    ...ax.map((a) => C(a.name, a.field === "centroid" ? fmt(a.v, 0) : a.field === "side" ? `${fmt(a.v * 100, 0)}%` : fmt(a.v), AXIS_U[a.field] ?? "", 2)),
    C("last", last ? `${fmt(last.I)} · ${fin(last.bpm) ? last.bpm : "–"} · ${last.camelot || "–"}` : "–", "", 2),
    C("lib", String(library.n), library.n >= 5 ? "tracks" : "of 5", 3),
  ];
}
const PLUG: Record<string, string> = { bass_enhancer: "bass enh", equalizer: "eq", multiband_compressor: "mb comp", compressor: "comp",
  crystalizer: "crystal", stereo_tools: "stereo", bass_loudness: "bass loud", deesser: "de-ess", multiband_gate: "mb gate", echo_canceller: "echo c" };
function faceChain(s: Stats, eeD: number): Cell[] {
  const c = chain, sv = c?.stream, g = c?.graph, sk = c?.sink;
  const ff = (f: string): string => (f || "").replace("float32le", "F32").replace("s32le", "S32").replace("s16le", "S16").replace("s24le", "S24");
  const k = (r: number): string => (r ? `${(r / 1000).toFixed(r % 1000 ? 1 : 0)}k` : "–");
  void s; void eeD;
  return [
    C("quantum", g ? `${g.quantum}${g.quantum !== g.defaultQuantum ? `<s>≠${g.defaultQuantum}</s>` : ""}` : "–", sk ? `${fmt(sk.latencyMs)}ms` : "", 1),
    C("xruns", sk?.xruns ? `<s>${sk.xruns}</s>` : "0", "", 1),
    C("src", sv ? `${ff(sv.format)} ${k(sv.rate)}${sv.rate && g?.rate && sv.rate !== g.rate ? `<s>→${k(g.rate)}</s>` : ""}` : "–", "", 2),
    C("vol", sv ? fmt(sv.volumeDb) : "–", "dB", 2), C("dsp", fmt(XS.load * 100, 1), "%", 2),
    C("align", ee ? fmt(ee.delayMs) : "–", "ms", 3), C("sink", sk ? `${ff(sk.format)} ${k(sk.rate)}` : "–", "", 3),
    C("tap", esc(st.tap || tap), "", 3), C("hud", String(fps), "fps", 3),
    C("preset", esc(String(c?.ee?.preset ?? "–")), "", 2),
    C("stack", `${(c?.ee?.plugins ?? []).filter((p: { bypass: boolean }) => !p.bypass).length}/${(c?.ee?.plugins ?? []).length}`, "on", 2),
    ...(c?.ee?.plugins ?? []).map((p: { name: string; bypass: boolean }) => Fl(p.bypass ? `<i>${esc(PLUG[p.name] ?? p.name)} off</i>` : esc(PLUG[p.name] ?? p.name.replace(/_/g, " ")), 3)),
  ];
}

const DEG = ["1", "♭2", "2", "♭3", "3", "4", "♯4", "5", "♭6", "6", "♭7", "7"];
function faceFunc(s: Stats): Cell[] {
  return [
    C("now", s.roman ? `<b>${s.roman}</b>` : "–", esc(s.chordScore > 0.6 ? s.chord : ""), 0),
    C("function", s.func || "–", "", 1),
    C("progression", s.prog ? (s.prog.unnamed ? "<i>unnamed loop</i>" : esc(`${s.prog.approx ? "≈ " : ""}${s.prog.jp ? s.prog.jp + " " : ""}${s.prog.name}`)) : "–", "", 1),
    C("as", s.prog ? s.prog.romans : "–", "", 2),
    C("last", s.timeline.slice(-5).map((t) => t.roman).join(" ") || "–", "", 2),
    C("key", s.key ? short(s.key) : "–", "", 3),
  ];
}
function faceScale(s: Stats): Cell[] {
  const md = s.mode;
  return [
    C("mode", md ? `<b>${md.name}</b>` : "–", "", 0),
    C("colour", md?.char || "–", "", 1),
    C("tonic", s.key ? NOTES[s.keyRoot] : "–", "", 2),
    ...(md?.charDeg ?? []).map((d) => C(DEG[d], `${(s.prof[(s.keyRoot + d) % 12] * 100).toFixed(0)}%`, "of notes", 2)),
    C("scale", md ? md.scale.map((d) => DEG[d]).join(" ") : "–", "", 3),
  ];
}
function faceNeck(s: Stats): Cell[] {
  const nk = s.neck;
  return [
    C("groove", nk?.groove ? `<b>${esc(nk.groove)}</b>` : "–", "", 0),
    ...["low", "mid", "high"].map((b, i) => C(b, nk ? esc(nk.names[i] || nk.euclid[i] || `${nk.active[i].length} hits`) : "–", "", 1)),
    C("swing", fin(s.swing) ? `${s.swing.toFixed(0)}%` : "–", "", 2),
    C("bar", nk ? `${nk.steps} steps` : "–", fin(s.bpm) ? `@${s.bpm}` : "", 3),
  ];
}
const FUNC_NOTE: Record<string, string> = {
  tonic: "home: stable, feels resolved", subdominant: "moves away from home, prepares the dominant",
  dominant: "tension that wants to resolve to the tonic", secondary: "a dominant aimed at a chord other than the tonic",
  borrowed: "taken from the parallel major/minor for colour", chromatic: "outside both the key and its parallel",
};
const PROG_NOTE: Record<string, string> = {
  "Royal Road": "the J-pop staple: climbs IV→V, then lands on the bittersweet iii→vi instead of home",
  "Just the Two of Us": "IVmaj7–III7–vi: the III7 is a secondary dominant pulling into vi (丸の内サディスティック, Grover Washington Jr.)",
  Komuro: "vi–IV–V–I, the loop of 90s Komuro-family J-pop",
  Canon: "Pachelbel's stepping bass I–V–vi–iii–IV–I–IV–V",
  "Axis (I–V–vi–IV)": "the four chords of countless pop songs, in any rotation (in minor: i–VI–III–VII)",
  "50s / doo-wop": "I–vi–IV–V, the 'Stand by Me' loop",
  "Andalusian cadence": "descending i–♭VII–♭VI–V (flamenco, 'Hit the Road Jack')",
  "ii–V–I": "the jazz cadence: subdominant → dominant → tonic",
  "minor plagal (borrowed iv)": "IV turns minor (iv) just before home: the bittersweet borrowed iv",
  "IV–V–vi": "a royal-road start that sidesteps to vi (deceptive cadence feel)",
  "circle of fifths (vi–ii–V–I)": "each root a 5th below the last, walking home (Fly Me to the Moon, 'I Will Survive')",
  "I–vi–ii–V turnaround": "the jazz / rhythm-changes turnaround: doo-wop with ii in place of IV",
  "Aeolian loop (i–♭VII–♭VI)": "the minor rock descent (All Along the Watchtower, Stairway's fanfare)",
  "Mixolydian (I–♭VII–IV)": "the classic-rock ♭VII swagger (Sweet Child o' Mine, Hey Jude's coda)",
  "I–IV–V": "the three chords of blues, folk and early rock'n'roll",
};
// shown when the match forgave one slip (an extra chord, or a chord read as its relative)
const PROG_APPROX = "≈ near match: one chord was extra or misread";
const MODE_NOTE: Record<string, string> = {
  Dorian: "natural minor with a raised 6th: minor but brighter (So What, Scarborough Fair)",
  Phrygian: "natural minor with a flat 2nd: dark, Spanish / metal colour",
  Lydian: "major with a raised 4th: floating, dreamy (film scores)",
  Mixolydian: "major with a flat 7th: bluesy, rock (Sweet Home Alabama)",
  "harmonic minor": "natural minor with a raised 7th: the leading tone that makes V major",
  "melodic minor": "natural minor with raised 6th and 7th: jazz minor",
  "Ionian (major)": "the plain major scale", "Aeolian (natural minor)": "the plain natural minor scale",
};
const FUNC_COL = (kind: string): string => kind === "tonic" ? T.cyan : kind === "subdominant" ? T.yellow
  : kind === "dominant" || kind === "secondary" ? T.orange : kind === "borrowed" ? T.magenta : T.muted;
function funcGeom(): { W: number; H: number; topH: number; tlY: number; tlH: number; progY: number } {
  const W = tFunc.cv.width, H = tFunc.cv.height, topH = Math.round(H * 0.4), progH = 13 * dpr;
  return { W, H, topH, tlY: topH + 3 * dpr, tlH: Math.max(12 * dpr, H - topH - progH - 6 * dpr), progY: H - progH };
}
let tlN = 0, tlLast = 0; const tlW: number[] = []; // displayed chord-strip widths, newest first
// CHORD FUNCTIONS: the chord as a roman numeral in the key, coloured by job; the last chords as a timeline; named loops
let funcAt = 0;
function drawFunc(): void {
  const { c } = tFunc, s = S, { W, H, topH, tlY, tlH, progY } = funcGeom();
  c.clearRect(0, 0, W, H);
  c.textBaseline = "middle"; c.textAlign = "left";
  if (!s || !s.key || s.keyScore <= 0.5) { c.font = font(10); c.fillStyle = T.muted; c.fillText("listening for chords in a key…", 2 * dpr, H / 2); return; }
  const rn = s.roman || "–";
  c.font = font(Math.max(12, Math.min(28, (topH / dpr) * 0.8))); c.fillStyle = s.roman ? FUNC_COL(s.kind) : T.muted;
  c.fillText(rn, 2 * dpr, topH / 2);
  const x2 = 2 * dpr + c.measureText(rn).width + 8 * dpr;
  c.font = font(10); c.fillStyle = T.fg; c.fillText(s.chordScore > 0.6 ? s.chord : "", x2, topH * 0.32);
  c.fillStyle = T.muted; c.fillText(s.func || "", x2, topH * 0.72);
  const tl = s.timeline;
  if (tl.length) {
    // widths are shares of the chords' durations. The live chord grows between the 10 Hz stats (extrapolated) and every
    // width glides, keyed by distance from the newest chord so the strip slides when a chord is added.
    const live = playing() ? Math.min(0.25, (performance.now() - statsAt) / 1000) : 0;
    const dur = tl.map((t, i) => Math.max(0.3, t.dur + (i === tl.length - 1 ? live : 0)));
    const now = performance.now(), kk = ease(Math.min(0.25, (now - funcAt) / 1000), 0.12), lastDur = tl[tl.length - 1].dur;
    if (tl.length > tlN || lastDur < tlLast - 0.05) tlW.unshift(0.3); // a new chord began: it grows from nothing
    tlN = tl.length; tlLast = lastDur; tlW.length = tl.length;
    for (let i = 0; i < tl.length; i++) {
      const k = tl.length - 1 - i;
      tlW[k] = tlW[k] === undefined ? dur[i] : tlW[k] + (dur[i] - tlW[k]) * kk;
    }
    const tot = tlW.reduce((a, d) => a + d, 0);
    let x = 0;
    c.textAlign = "center";
    tl.forEach((t, i) => {
      const w = (tlW[tl.length - 1 - i] / tot) * W, col = FUNC_COL(t.kind);
      c.fillStyle = rgba(col, i === tl.length - 1 ? 0.45 : 0.2); c.fillRect(x + dpr, tlY, w - 2 * dpr, tlH);
      c.fillStyle = col; c.fillRect(x + dpr, tlY + tlH - 2 * dpr, w - 2 * dpr, 2 * dpr);
      if (w > 18 * dpr) { c.fillStyle = T.fg; c.fillText(t.roman, x + w / 2, tlY + tlH / 2); }
      x += w;
    });
  }
  c.textAlign = "left"; c.font = font(10);
  c.fillStyle = s.prog && !s.prog.unnamed ? T.accent : s.prog ? T.subtle : T.muted;
  c.fillText(s.prog ? (s.prog.unnamed ? `loop · ${s.prog.romans}` : `${s.prog.approx ? "≈ " : ""}${s.prog.jp ? s.prog.jp + " " : ""}${s.prog.name} · ${s.prog.romans}`) : "no named progression yet", 2 * dpr, progY + 6 * dpr);
  funcAt = performance.now();
}
function scaleGeom(): { W: number; H: number; cw: number; top: number; bot: number } {
  const W = tScale.cv.width, H = tScale.cv.height;
  return { W, H, cw: W / 12, top: 4 * dpr, bot: H - 24 * dpr };
}
// SCALE · MODE: how much the track uses each of the 12 degrees above its tonic; the mode's scale outlined, its colour note lit
function drawScale(): void {
  const { c } = tScale, s = S, { W, H, cw, top, bot } = scaleGeom();
  c.clearRect(0, 0, W, H);
  if (!s || !s.key || s.keyScore <= 0.5) { c.font = font(10); c.fillStyle = T.muted; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText("needs a key", 2 * dpr, H / 2); return; }
  const md = s.mode, inSc = new Set(md?.scale ?? []), lit = new Set(md?.charDeg ?? []);
  let mx = 1e-9;
  for (let d = 0; d < 12; d++) mx = Math.max(mx, s.prof[(s.keyRoot + d) % 12]);
  c.textAlign = "center"; c.textBaseline = "top";
  for (let d = 0; d < 12; d++) {
    const x = d * cw, h = (s.prof[(s.keyRoot + d) % 12] / mx) * (bot - top);
    if (inSc.has(d)) { c.strokeStyle = lit.has(d) ? T.accent : T.surface2; c.lineWidth = dpr; c.strokeRect(x + cw * 0.1, top, cw * 0.8, bot - top); }
    c.fillStyle = lit.has(d) ? T.accent : inSc.has(d) ? rgba(T.fg, 0.55) : rgba(T.subtle, 0.25);
    c.fillRect(x + cw * 0.2, bot - h, cw * 0.6, h);
    c.font = font(9); c.fillStyle = lit.has(d) ? T.accent : inSc.has(d) ? T.fg : T.muted;
    c.fillText(DEG[d], x + cw / 2, bot + 2 * dpr);
    c.fillStyle = T.muted; c.fillText(NOTES[(s.keyRoot + d) % 12], x + cw / 2, bot + 12 * dpr);
  }
  if (lab("scale") && md) { c.font = font(10); tag(c, `${NOTES[s.keyRoot]} ${md.name}${md.char ? ` · ${md.char}` : ""}`, 3 * dpr, 10 * dpr, T.fg, "left"); }
}
function neckGeom(): { cx: number; cy: number; R: number } {
  const W = tNeck.cv.width, H = tNeck.cv.height;
  return { cx: W / 2, cy: H / 2, R: Math.min(W, H) / 2 - 8 * dpr };
}
const NECK_R = [0.42, 0.68, 0.94]; // low · mid · high rings
// RHYTHM NECKLACE: one bar per layer on a circle (step 0 at the top, clockwise); a pattern is a shape, whatever its start
function drawNeck(now: number): void {
  const { c, cv } = tNeck, s = S, { cx, cy, R } = neckGeom(), nk = s?.neck;
  c.clearRect(0, 0, cv.width, cv.height);
  if (R < 8) return;
  const steps = nk?.steps ?? 16, ang = (k: number): number => -Math.PI / 2 + (k / steps) * 2 * Math.PI;
  c.lineWidth = dpr;
  for (const rr of NECK_R) { c.strokeStyle = T.surface1; c.beginPath(); c.arc(cx, cy, rr * R, 0, 2 * Math.PI); c.stroke(); }
  for (let k = 0; k < steps; k += 4) { // beats
    const a = ang(k);
    c.strokeStyle = T.surface2; c.beginPath(); c.moveTo(cx + Math.cos(a) * 0.3 * R, cy + Math.sin(a) * 0.3 * R); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke();
  }
  c.textAlign = "center"; c.textBaseline = "middle";
  if (!nk) { c.font = font(9); c.fillStyle = T.muted; c.fillText("needs a tempo lock", cx, cy); return; }
  const cols = [T.red, T.yellow, T.cyan]; // the theme frequency code: low · mid · high
  nk.bands.forEach((band, b) => {
    const rr = NECK_R[b] * R, act = nk.active[b];
    if (act.length >= 2) {
      c.beginPath();
      act.forEach((k, i) => { const a = ang(k), x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
      c.closePath(); c.fillStyle = rgba(cols[b], 0.12); c.fill(); c.strokeStyle = rgba(cols[b], 0.85); c.lineWidth = 1.5 * dpr; c.stroke();
    }
    for (let k = 0; k < steps; k++) {
      const a = ang(k), v = band[k];
      c.fillStyle = act.includes(k) ? cols[b] : rgba(cols[b], 0.2 + 0.45 * v);
      c.beginPath(); c.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, (1 + 2.2 * v) * dpr, 0, 2 * Math.PI); c.fill();
    }
  });
  if (fin(barWall) && fin(barMs) && barMs > 0) { // where we are in the bar
    const a = -Math.PI / 2 + (((((now - barWall) % barMs) + barMs) % barMs) / barMs) * 2 * Math.PI;
    c.strokeStyle = rgba(T.accent, 0.85); c.lineWidth = dpr; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke();
  }
  const g = nk.groove;
  if (g) {
    c.font = font(Math.max(8, Math.min(10, R / dpr / 4)));
    if (c.measureText(g).width > 0.75 * R && g.includes(" ")) {
      const cut = g.lastIndexOf(" ", Math.ceil(g.length / 2)) > 0 ? g.lastIndexOf(" ", Math.ceil(g.length / 2)) : g.indexOf(" ");
      tag(c, g.slice(0, cut), cx, cy - 6 * dpr, T.fg, "center"); tag(c, g.slice(cut + 1), cx, cy + 6 * dpr, T.fg, "center");
    } else tag(c, g, cx, cy, T.fg, "center");
  }
}

// arrangement: num = text fills the tile · stack = picture on top, text takes only the rows it needs ·
// side = round picture (full height) beside its text. Type floor 10 px: content yields, never the type.
const FLOOR = 10, CAP = 13, CHW = 0.61, LH = 1.25, GAP = 1.1;
const MIN_PIC: Record<string, number> = { loud: 56, rhythm: 64, tone: 56, bal: 70, stereo: 52, chain: 44, func: 62, scale: 54 };
const ROUND = new Set(["harm", "neck"]); // round pictures: beside their text in full mode
type Plan = { key: string; mode: string; lens: number[]; shown: number[]; cols: number; px: number; pic: number[]; face: number[] };
const plans = new Map<string, Plan>();
function arrMode(t: Tile): string {
  const d = depth[t.id] ?? 0;
  if (t.sec.classList.contains("extra")) return nerd ? (t.id === "track" ? "side" : "stack") : "";
  if (d === 2) return "side";
  if (d === 1 || nerdLvl === 1) return "num";
  if (nerdLvl === 2) return ROUND.has(t.id) ? "side" : "stack";
  return "";
}
function lab(id: string): boolean { const m = arrMode(TILE[id]); return m === "stack" || m === "side"; } // picture carries its values
function colsW(lens: number[], c: number): number { // grid width in em: per-column max-content + gaps
  let w = (c - 1) * GAP;
  for (let j = 0; j < c; j++) { let m = 0; for (let i = j; i < lens.length; i += c) m = Math.max(m, lens[i]); w += m * CHW; }
  return w;
}
function packFill(lens: number[], w: number, h: number): { cols: number; px: number } {
  let best = { cols: 1, px: 0 };
  for (let c = 1; c <= Math.min(4, lens.length); c++) {
    const px = Math.min(h / (Math.ceil(lens.length / c) * LH), w / colsW(lens, c));
    if (px > best.px + 0.2) best = { cols: c, px };
  }
  return best;
}
function packRows(lens: number[], w: number, px: number): { cols: number; rows: number } | null {
  let best: { cols: number; rows: number } | null = null;
  for (let c = 1; c <= Math.min(4, lens.length); c++) {
    if (colsW(lens, c) * px > w) continue;
    const rows = Math.ceil(lens.length / c);
    if (!best || rows < best.rows) best = { cols: c, rows };
  }
  return best;
}
function plan(id: string, mode: string, prios: number[], lens: number[], W: number, H: number, key: string): Plan {
  const upTo = (maxP: number): number[] => prios.map((p, j) => (p <= maxP ? j : -1)).filter((j) => j >= 0);
  const L = (ix: number[]): number[] => ix.map((j) => lens[j]);
  const base = { key, mode, lens };
  if (mode !== "stack") {
    const picW = mode === "num" ? 0 : ROUND.has(id) ? Math.min(H, W * 0.55) : id === "track" ? Math.min(H, W * 0.48) : W * 0.56;
    const fw = mode === "num" ? W : W - picW - 6;
    let last: Plan | null = null;
    for (const maxP of [3, 2, 1]) {
      const sh = upTo(maxP);
      if (!sh.length) continue; // a tile may have no headline cells: keep the smallest non-empty set instead
      const r = packFill(L(sh), fw, H);
      last = { ...base, shown: sh, cols: r.cols, px: clamp(r.px, 7.5, CAP), pic: [0, 0, picW, H], face: [W - fw, 0, fw, H] };
      if (r.px >= FLOOR) return last;
    }
    if (last) return last;
    return { ...base, shown: [], cols: 1, px: CAP, pic: [0, 0, mode === "num" ? 0 : W, H], face: [0, 0, mode === "num" ? W : 0, H] };
  }
  const maxFace = Math.max(0, Math.min(H - (MIN_PIC[id] ?? 50), H * 0.5)); // the picture keeps half the tile at least
  for (const px of [11, 10]) for (const maxP of [3, 2, 1]) {
    const sh = upTo(maxP);
    if (!sh.length) return { ...base, shown: [], cols: 1, px, pic: [0, 0, W, H], face: [0, H, W, 0] };
    const r = packRows(L(sh), W, px);
    if (!r) continue;
    const fh = Math.ceil(r.rows * px * LH) + 2;
    if (fh <= maxFace) return { ...base, shown: sh, cols: r.cols, px, pic: [0, 0, W, H - fh - 3], face: [0, H - fh, W, fh] };
  }
  let sh = upTo(1);
  if (!sh.length) sh = upTo(2).length ? upTo(2) : upTo(3);
  const r = packFill(L(sh), W, maxFace);
  return { ...base, shown: sh, cols: r.cols, px: clamp(r.px, 7.5, CAP), pic: [0, 0, W, H - maxFace - 3], face: [0, H - maxFace, W, maxFace] };
}
function box(el: HTMLElement, [x, y, w, h]: number[]): void {
  const st2 = el.style;
  st2.left = `${x}px`; st2.top = `${y}px`; st2.width = `${Math.max(0, w)}px`; st2.height = `${Math.max(0, h)}px`; st2.right = "auto"; st2.bottom = "auto";
}
function layoutFace(t: Tile, cells: Cell[]): void {
  const mode = arrMode(t);
  if (!mode) {
    if (t.sec.dataset.arr) { delete t.sec.dataset.arr; t.cv.removeAttribute("style"); t.face.removeAttribute("style"); plans.delete(t.id); queueLayout(); }
    return;
  }
  const area = t.cv.parentElement as HTMLElement, W = area.clientWidth, H = area.clientHeight;
  if (!W || !H) return;
  const pool = mode === "num" ? cells : cells.filter((c) => c.p > 0); // with the picture showing, p0 values live on it
  const live = pool.map((c) => vlen(c.h));
  let p = plans.get(t.id);
  const key = `${mode}|${W}|${H}|${pool.length}`;
  const same = !!p && p.key === key;
  if (!same || live.some((l, j) => l > p!.lens[j])) { // re-plan on a new shape, or when a value outgrows its slot (slots only grow)
    const lens = live.map((l, j) => Math.max(l, same ? p!.lens[j] : 0));
    p = plan(t.id, mode, pool.map((c) => c.p), lens, W, H, key);
    plans.set(t.id, p);
    t.sec.dataset.arr = mode;
    if (mode === "num") t.cv.removeAttribute("style"); else box(t.cv, p.pic);
    box(t.face, p.face);
    t.face.style.fontSize = `${p.px.toFixed(1)}px`;
    t.face.style.gridTemplateColumns = `repeat(${p.cols}, max-content)`;
    queueLayout();
  }
  const html = p!.shown.map((j) => `<span>${pool[j].h}</span>`).join("");
  if (t.face.innerHTML !== html) t.face.innerHTML = html;
}

// ---------- hover readouts ----------
let tipVisible = false, lastMouse = { x: 0, y: 0, el: null as HTMLElement | null };
function hideTip(): void { tipEl.style.display = "none"; tipVisible = false; }
function showTip(txt: string, mx: number, my: number): void {
  if (!txt) { hideTip(); return; }
  tipEl.textContent = txt; tipEl.style.display = "block"; tipVisible = true;
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  let x = mx + 14, y = my - h - 6;
  if (x + w > innerWidth - 4) x = mx - w - 14;
  if (y < 2) y = Math.min(innerHeight - h - 2, my + 16);
  tipEl.style.left = `${Math.max(2, x)}px`; tipEl.style.top = `${Math.max(2, y)}px`;
}
function hover(m: { x: number; y: number; el: HTMLElement | null }): void {
  const el = m.el;
  if (!el) { hideTip(); return; }
  const id = el.id === "lane" ? "lane" : el.dataset.m ?? "";
  const cv = id === "spec" ? spec : id === "radar" ? radar : id === "lane" ? laneCv : (el.querySelector(".cv canvas") as HTMLCanvasElement | null);
  if (!cv) { hideTip(); return; }
  const r = cv.getBoundingClientRect(), x = Math.floor((m.x - r.left) * dpr), y = Math.floor((m.y - r.top) * dpr);
  showTip(readout(id, x, y, cv), m.x, m.y);
}
function readout(id: string, x: number, y: number, cv: HTMLCanvasElement): string {
  const s = S;
  if (id === "spec") {
    if (x < 0 || y < 0 || x >= specW || y >= specH) return "";
    const back = Math.floor(specW - 1 - x), col = hHead - 1 - back;
    const f = FMIN * Math.exp(LOG_SPAN * (1 - (y + 0.5) / specH)), [note, cents] = noteOf(f);
    let v = -300;
    if (col >= 0 && col >= hHead - HCOLS) { const base = (col % HCOLS) * ROWS; for (let rr = yLo[y]; rr <= yHi[y]; rr++) v = Math.max(v, hDb[base + rr]); }
    v += tilt ? 0 : yTilt[y];
    return `${hz(f)}Hz · ${note} ${sgn(cents, 0)}¢ · ${fmt(v)} dB${tilt ? " (per 1/26 oct, pink-flat)" : " (per Hz)"} · ${(back * COL_S).toFixed(1)} s ago`;
  }
  if (id === "radar") {
    const { cx, cy } = radarGeom();
    let best = -1, bd = 14 * dpr;
    for (let b = 0; b < RADAR_BANDS; b++) {
      const { r, th } = radarArc(b);
      if (r < 1) continue;
      const px = cx + Math.sin(th) * r, py = cy - Math.cos(th) * r, dd = Math.hypot(px - x, py - y);
      if (dd < bd) { bd = dd; best = b; }
    }
    if (best < 0) return "radar · angle = where a band sits (front = mono, sides = panned, back = out of phase) · radius = level";
    const deg = (Math.atan2(rX[best], rY[best]) * 180) / Math.PI;
    return `${hz(bandHz(best))}Hz · ${Math.abs(deg) < 3 ? "centre" : `${Math.abs(deg).toFixed(0)}° ${deg < 0 ? "L" : "R"}`} · phase ${sgn(rY[best], 2)} · ${fmt(rLev[best])} dB`;
  }
  if (id === "lane") {
    const len = nowP.length ?? 0;
    if (x < 0 || x >= cv.width) return "";
    if (!len || !laneN) return "track lane · fills in as the song plays (needs Spotify)";
    const p = (x / cv.width) * len, b = Math.min(laneN - 1, Math.floor(p / LANE_RES));
    const src = Number.isFinite(laneM[b]) ? { m: laneM[b], lo: laneLo[b], mid: laneMid[b], hi: laneHi[b], tag: "" } :
      ghost && Number.isFinite(ghost.m[b]) ? { m: ghost.m[b], lo: ghost.lo[b], mid: ghost.mid[b], hi: ghost.hi[b], tag: " (last play)" } : null;
    return src ? `${mmss(p)} · M ${fmt(src.m)} LUFS · low/mid/high ${fmt(src.lo, 0)}/${fmt(src.mid, 0)}/${fmt(src.hi, 0)} dB${src.tag}` : `${mmss(p)} · not heard yet`;
  }
  if (!s) return "";
  if (id === "loud") {
    const n = Math.min(HIST, hCount), step = cv.width / (HIST - 1), i = Math.round((x - (cv.width - (n - 1) * step)) / step);
    if (i < 0 || i >= n) return "loudness history (20 s): M = 400 ms, S = 3 s, I = whole track (gated), shaded = peak-to-M gap";
    return `${((n - 1 - i) / 10).toFixed(1)} s ago · M ${fmt(histAt(histM, n, i))} · S ${fmt(histAt(histS, n, i))} · peak ${fmt(histAt(histP, n, i))} dBTP`;
  }
  if (id === "rhythm") {
    const { Wg, vh } = rhythmGeom();
    if (y > cv.height - vh && x < Wg && tempo) {
      const b = Math.round(BPM_MIN + (x / Wg) * (BPM_MAX - BPM_MIN)), i = clamp(b - BPM_MIN, 0, NB - 1);
      return `${b} BPM · vote ${tempo.votes[i].toFixed(2)} · prior ${PRIOR[i].toFixed(2)} (likes ~140 and common tempos) · lock needs 2 s and +15%`;
    }
    if (x < Wg) return "onset function (spectral flux) for the last 4 s · lines = predicted beat grid";
    return `pulse flashes on each predicted beat · visual offset ${sgn(offsetMs, 0)} ms (, and . to shift by 5)`;
  }
  if (id === "tone") {
    const f = FMIN * Math.exp((x / cv.width) * LOG_SPAN), r = clamp(Math.floor((x / cv.width) * ROWS), 0, ROWS - 1), ref = toneRef();
    return `${hz(f)}Hz: ${sgn(LT[r] - ref)} dB vs pink (flat line) · tilt ${fmt(s.slope)} dB/oct (pink −3) · centroid ${fmt(s.centroid, 0)} Hz` +
      ` = ${brightWord(s.centroid)} (dark <700 · warm <1.4k · balanced <2.8k · bright <4.5k) · 95% of energy below ${hz(s.rolloff)}Hz`;
  }
  if (id === "bal") {
    const b = clamp(Math.floor((x / cv.width) * BAL.length), 0, BAL.length - 1), [name, f0, f1, w1, w0] = BAL[b], lib = libBal();
    return `${name} ${hz(f0)}–${hz(f1)} Hz: ${sgn(s.bal[b])} dB vs the mix's per-octave mean — "${w1}" above +6, "${w0}" below −6` +
      (lib && fin(lib[b]) ? ` · your median ${sgn(lib[b])}` : "");
  }
  if (id === "stereo") {
    const b = clamp(Math.floor((x / cv.width) * RADAR_BANDS), 0, RADAR_BANDS - 1), deg = (Math.atan2(rX[b], rY[b]) * 180) / Math.PI;
    return `${hz(bandHz(b))}Hz: side ${fmt(((1 - rY[b]) / 2) * 100, 0)}% · ${Math.abs(deg) < 3 ? "centre" : `${Math.abs(deg).toFixed(0)}° ${deg < 0 ? "L" : "R"}`}` +
      ` · whole mix ${fmt(s.side * 100, 0)}% (line) · mono loss ${fmt(s.monoLoss)} dB · shaded = below 120 Hz, keep mono · colour = pan (blue L, magenta R)`;
  }
  if (id === "harm") {
    const { cx, cy, R, r0 } = harmGeom(), d = Math.hypot(x - cx, y - cy);
    if (d < r0) return `chord ${s.chordScore > 0.6 ? s.chord : "–"} (${fmt(s.chordScore, 2)}) · key ${s.key || "–"} r ${fmt(s.keyScore, 2)} · ${s.keyTop.slice(1).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(" · ")}`;
    if (d > R + 4 * dpr) return "";
    let a = Math.atan2(y - cy, x - cx) + Math.PI / 2;
    if (a < 0) a += 2 * Math.PI;
    const pc = FIFTHS[Math.round(a / (Math.PI / 6)) % 12];
    return `${NOTES[pc]} · chroma ${fmt(s.chroma[pc], 2)}${s.chordTones.includes(pc) && s.chordScore > 0.6 ? ` · in ${s.chord}` : ""} · circle of fifths`;
  }
  if (id === "func") {
    const { W, tlY, tlH, progY } = funcGeom(), tl = s.timeline;
    if (y >= progY && s.prog?.unnamed) return `${s.prog.romans}: a chord loop with no common name, repeated twice in a row`;
    if (y >= progY && s.prog) return `${s.prog.jp ? s.prog.jp + " · " : ""}${s.prog.name} (${s.prog.pat} in major terms): ${PROG_NOTE[s.prog.name] ?? ""}${s.prog.approx ? ` (${PROG_APPROX})` : ""}`;
    if (y >= tlY && y <= tlY + tlH && tl.length) {
      const tot = tl.reduce((a, t) => a + Math.max(0.3, t.dur), 0);
      let x0 = 0;
      for (const t of tl) { const w = (Math.max(0.3, t.dur) / tot) * W; if (x < x0 + w) return `${t.roman} = ${t.name} · ${t.func} · held ${t.dur.toFixed(1)} s — ${FUNC_NOTE[t.kind] ?? ""}`; x0 += w; }
    }
    return s.roman ? `${s.chord} is ${s.roman} in ${s.key}: ${s.func} — ${FUNC_NOTE[s.kind] ?? ""}` : "roman numerals need a confident key and chord";
  }
  if (id === "scale") {
    const md = s.mode;
    if (!md) return "the scale degrees a track uses need a key first";
    const d = clamp(Math.floor((x / cv.width) * 12), 0, 11), u = s.prof[(s.keyRoot + d) % 12] * 100, inSc = md.scale.includes(d);
    return `${DEG[d]} (${NOTES[(s.keyRoot + d) % 12]}): ${u.toFixed(0)}% of the notes · ${inSc ? `in ${md.name}` : "outside the mode"}` +
      (md.charDeg.includes(d) ? ` — ${md.char}: ${MODE_NOTE[md.name] ?? ""}` : ` · ${md.name}: ${MODE_NOTE[md.name] ?? ""}`);
  }
  if (id === "neck") {
    const nk = s.neck;
    if (!nk) return "rhythm necklace: needs a tempo lock";
    const { cx, cy } = neckGeom();
    let a = Math.atan2(y - cy, x - cx) + Math.PI / 2;
    if (a < 0) a += 2 * Math.PI;
    const k = Math.round((a / (2 * Math.PI)) * nk.steps) % nk.steps, per = nk.steps / (nk.steps === 12 ? 3 : 4);
    const where = `${Math.floor(k / per) + 1}${["", "e", "&", "a"][Math.round(((k % per) / per) * 4)] ?? ""}`;
    const v = nk.bands.map((b) => `${(b[k] * 100).toFixed(0)}`).join("/");
    return `step ${k + 1}/${nk.steps} (${where}) · low/mid/high ${v}% · ${["low", "mid", "high"].map((b, i) => `${b}: ${nk.names[i] || nk.euclid[i] || "–"}`).join(" · ")}`;
  }
  if (id === "track") {
    const { cx, cy } = trackGeom(), ax = axes();
    let a = Math.atan2(y - cy, x - cx) + Math.PI / 2;
    if (a < 0) a += 2 * Math.PI;
    const k = Math.round(a / (Math.PI / 3)) % 6, ai = ax[k], p = pct(ai.field, ai.v);
    return `${ai.name}: ${ai.field === "centroid" ? fmt(ai.v, 0) : ai.field === "side" ? fmt(ai.v * 100, 0) + "%" : fmt(ai.v)} ${ai.unit}` +
      (fin(p) ? ` → higher than ${Math.round(p * 100)}% of ${library.n} logged tracks` : ` (fixed range ${ai.lo}…${ai.hi}; percentiles after 5 logged tracks)`);
  }
  if (id === "chain") {
    const pl = (chain?.ee?.plugins ?? []).map((p: { name: string; bypass: boolean }) => `${p.name.replace(/_/g, " ")}${p.bypass ? " (off)" : ""}`).join(" → ");
    if (!ee) return `Easy Effects "${chain?.ee?.preset ?? "?"}": ${pl || "empty"} — measuring the curve…`;
    const f = FMIN * Math.exp((x / cv.width) * LOG_SPAN), i = clamp(Math.floor((Math.log(f / FMIN) / LOG_SPAN) * XF_BANDS), 0, XF_BANDS - 1);
    return `Easy Effects at ${hz(f)}Hz: ${sgn(ee.h[i])} dB · coherence ${fmt(ee.coh[i], 2)} (1 = linear EQ, low = dynamics/saturation) · stream alignment ${fmt(ee.delayMs)} ms`;
  }
  return "";
}
for (const el of [mainEl, laneEl]) {
  el.addEventListener("mousemove", (e) => {
    lastMouse = { x: e.clientX, y: e.clientY, el: (e.target as HTMLElement).closest<HTMLElement>(".mod, #lane") };
    hover(lastMouse);
  });
  el.addEventListener("mouseleave", hideTip);
}

// ---------- keys: focus (h/l), depth (j/k), nerd (n), help (?) ----------
// ---------- modules + layouts: any visualizer in any slot, 4 layouts (keys 1–4) saved to ~/.config/audio-hud/layout.json ----------
type ModDef = { id: string; title: string; desc: string; el: HTMLElement; square?: boolean };
const MOD_DEFS: ModDef[] = [
  { id: "spec", title: "spectrogram", desc: "multi-resolution FFT; hover for Hz / note / dB", el: $("specWrap") },
  { id: "radar", title: "stereo radar", desc: "where each band sits: pan, phase, level", el: radarWrap, square: true },
  { id: "loud", title: "loudness", desc: "LUFS M/S/I, LRA, true peak, PLR / PSR / DR", el: tLoud.sec },
  { id: "rhythm", title: "rhythm", desc: "onset function, tempo votes, beat pulse", el: tRhythm.sec },
  { id: "neck", title: "rhythm necklace", desc: "one bar per layer on a circle; named patterns, Euclidean rhythms", el: tNeck.sec },
  { id: "tone", title: "tone", desc: "long-term spectrum vs pink, tilt, centroid, bandwidth", el: tTone.sec },
  { id: "bal", title: "balance", desc: "8 bands vs pink noise", el: tBal.sec },
  { id: "stereo", title: "stereo width", desc: "side share per band, mono bass", el: tStereo.sec },
  { id: "harm", title: "harmony", desc: "circle of fifths: chroma, chord, key", el: tHarm.sec },
  { id: "func", title: "chord functions", desc: "roman numerals, tonic / subdominant / dominant, named progressions", el: tFunc.sec },
  { id: "scale", title: "scale · mode", desc: "scale degrees the track uses; Dorian, Mixolydian…", el: tScale.sec },
  { id: "track", title: "track radar", desc: "6 axes as percentiles of your play log", el: tTrack.sec },
  { id: "chain", title: "chain", desc: "Easy Effects stack + measured curve, PipeWire", el: tChain.sec },
];
const DEF: Record<string, ModDef> = Object.fromEntries(MOD_DEFS.map((m) => [m.id, m]));
type Slot = { id: string; w: number; nerd?: boolean }; // w: your width factor · nerd: only shown in nerd mode
type Layout = { name: string; slots: Slot[] };
const mkSlots = (ids: string, nerdIds = ""): Slot[] =>
  [...ids.split(" ").map((id) => ({ id, w: 1 })), ...nerdIds.split(" ").filter(Boolean).map((id) => ({ id, w: 1, nerd: true }))];
const DEFAULT_LAYOUTS = (): Layout[] => [
  { name: "mix", slots: mkSlots("spec radar loud rhythm tone bal stereo harm", "track chain") },
  { name: "theory", slots: mkSlots("spec harm func scale neck rhythm") },
  { name: "groove", slots: mkSlots("spec radar rhythm neck loud stereo tone") },
  { name: "everything", slots: mkSlots("spec radar loud rhythm neck tone bal stereo harm func scale track chain") },
];
let layouts: Layout[] = DEFAULT_LAYOUTS(), cur = 0;
const parkEl = $<HTMLDivElement>("parking"), pickerEl = $<HTMLDivElement>("picker");
const slots = (): Slot[] => layouts[cur].slots;
const slotOn = (sl: Slot): boolean => !!DEF[sl.id] && (!sl.nerd || nerd) && !(sl.id === "chain" && !eeActive);
const shownIds = (): string[] => slots().filter(slotOn).map((sl) => sl.id);
const depth: Record<string, number> = {};
let focus = -1;
const maxDepth = (m: string): number => (m === "radar" || m === "track" || m === "chain" ? 0 : 2);
// base widths per mode (× your slot factor); round pictures need height AND a text column beside them in full mode
const GLANCE_W: Record<string, number> = { spec: 2.5, loud: 1.4, func: 1.3 };
const NERD_W: Record<string, number> = { spec: 1.3, loud: 1.7, rhythm: 1.25, tone: 1.05, bal: 0.85, stereo: 1, harm: 1.15, track: 1.35, chain: 1.15, func: 1.4, scale: 1.1, neck: 1 };
const FULL_W: Record<string, number> = { spec: 1.3, loud: 1.5, rhythm: 1.1, tone: 1.15, bal: 1, stereo: 1, harm: 1.35, track: 1.35, chain: 1, func: 1.5, scale: 1.2, neck: 1.25 };
function applyLayout(): void {
  const seen = new Set<string>();
  for (const sl of slots()) {
    const d = DEF[sl.id];
    if (!d || seen.has(sl.id)) continue;
    seen.add(sl.id);
    mainEl.appendChild(d.el); // DOM order = slot order (a moved canvas keeps its pixels)
    d.el.classList.toggle("off", !slotOn(sl));
    if (!d.square) {
      const g = String(+(((full ? FULL_W : nerd ? NERD_W : GLANCE_W)[sl.id] ?? 1) * sl.w * (depth[sl.id] === 2 ? 3 : 1)).toFixed(3));
      if (d.el.style.flexGrow !== g) d.el.style.flexGrow = g;
    }
  }
  for (const d of MOD_DEFS) if (!seen.has(d.id) && d.el.parentElement !== parkEl) parkEl.appendChild(d.el);
  queueLayout();
}
function applyMods(): void {
  appEl.classList.toggle("nerd", nerd); appEl.classList.toggle("full", full);
  const vis = shownIds();
  for (const d of MOD_DEFS) {
    const dd = depth[d.id] ?? 0;
    d.el.classList.toggle("d1", dd === 1); d.el.classList.toggle("d2", dd === 2);
    d.el.classList.toggle("focus", focus >= 0 && vis[focus] === d.id);
  }
  applyLayout();
  if (S) updateText();
}
let saveTimer = 0;
function saveLayouts(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void fetch("/layout", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ cur, layouts, sources: src }) }).catch(() => {});
  }, 300) as unknown as number;
}
function sanitize(l: any, i: number): Layout {
  const seen = new Set<string>(), def = DEFAULT_LAYOUTS()[i];
  const sl: Slot[] = (Array.isArray(l?.slots) ? l.slots : []).filter((x: any) => DEF[x?.id] && !seen.has(x.id) && !!seen.add(x.id))
    .map((x: any) => ({ id: String(x.id), w: clamp(Number(x.w) || 1, 0.3, 4), ...(x.nerd ? { nerd: true } : {}) }));
  return { name: String(l?.name ?? def?.name ?? `layout ${i + 1}`), slots: sl.length ? sl : def?.slots ?? mkSlots("spec") };
}
async function loadLayouts(): Promise<void> {
  try {
    const j = await (await fetch("/layout")).json();
    if (Array.isArray(j.layouts)) {
      layouts = DEFAULT_LAYOUTS().map((def, i) => (j.layouts[i] ? sanitize(j.layouts[i], i) : def));
      cur = clamp(Number(j.cur) || 0, 0, layouts.length - 1);
    }
    const sj = j.sources;
    if (sj && (sj.mode === "only" || sj.mode === "except") && Array.isArray(sj.apps) && sj.apps.length) {
      src = { mode: sj.mode, apps: sj.apps.map((x: unknown) => String(x).toLowerCase()) };
      restartSource();
    }
  } catch { /* no saved layout yet */ }
  focus = -1; applyMods();
}
const edited = (): void => { applyMods(); saveLayouts(); };
function focusedSlot(): number { const id = shownIds()[focus]; return id ? slots().findIndex((x) => x.id === id) : -1; }
function moveFocused(dir: number): void { // H / L: trade places with the visible neighbour
  const vis = shownIds(), id = vis[focus], other = vis[focus + dir];
  if (!id || !other) return;
  const L = slots(), a = L.findIndex((x) => x.id === id), b = L.findIndex((x) => x.id === other);
  [L[a], L[b]] = [L[b], L[a]];
  focus += dir; edited();
}
function moveSlot(id: string, target: string, after: boolean): void { // drag & drop
  const L = slots(), i = L.findIndex((x) => x.id === id);
  if (i < 0 || id === target) return;
  const [sl] = L.splice(i, 1), j = L.findIndex((x) => x.id === target);
  L.splice(j < 0 ? L.length : after ? j + 1 : j, 0, sl);
  focus = shownIds().indexOf(id); edited();
}
// picker: a grid (the strip is too short for a list); hjkl/arrows, enter, esc; a visualizer shown elsewhere trades slots
let pick: { mode: "swap" | "add"; at: number; sel: number } | null = null;
const PICK_COLS = 3;
function openPicker(mode: "swap" | "add", at: number): void {
  const curId = slots()[at]?.id;
  const sel = mode === "swap" ? MOD_DEFS.findIndex((d) => d.id === curId) : MOD_DEFS.findIndex((d) => !slots().some((x) => x.id === d.id));
  pick = { mode, at, sel: Math.max(0, sel) };
  renderPicker();
}
function closePicker(): void { pick = null; pickerEl.classList.remove("on"); hideTip(); }
function renderPicker(): void {
  if (!pick) { closePicker(); return; }
  const used = new Set(slots().map((x) => x.id));
  pickerEl.innerHTML = `<div class="hd">${pick.mode === "add" ? "add" : "swap"} visualizer · hjkl · enter · esc</div>` +
    MOD_DEFS.map((d, i) => `<div data-i="${i}" class="${i === pick!.sel ? "sel" : ""}${used.has(d.id) ? " used" : ""}">${d.title}${used.has(d.id) ? "<i> ·shown</i>" : ""}</div>`).join("");
  pickerEl.classList.add("on");
  const t = DEF[slots()[pick.at]?.id]?.el, r = (t && t.parentElement === mainEl ? t : mainEl).getBoundingClientRect();
  const w = pickerEl.offsetWidth, h = pickerEl.offsetHeight, x = clamp(r.left, 2, innerWidth - w - 2), y = clamp(r.top, 2, innerHeight - h - 2);
  pickerEl.style.left = `${x}px`; pickerEl.style.top = `${y}px`;
  const d = MOD_DEFS[pick.sel];
  showTip(`${d.title}: ${d.desc}`, x + w, y + 14);
}
function choosePick(i: number): void {
  if (!pick) return;
  const id = MOD_DEFS[i].id, L = slots(), at = pick.at, ex = L.findIndex((x) => x.id === id);
  if (pick.mode === "swap" && L[at]) {
    if (ex >= 0 && ex !== at) L[ex].id = L[at].id; // already shown elsewhere: the two slots trade visualizers
    L[at].id = id;
  } else if (pick.mode === "add") {
    let pos = Math.min(at + 1, L.length);
    if (ex >= 0) { L.splice(ex, 1); if (ex < pos) pos--; }
    L.splice(pos, 0, { id, w: 1 });
  }
  closePicker();
  focus = shownIds().indexOf(id); edited();
}
// source picker: listen to one app, several, or all but some (enter = listen to, x / shift-click = leave out)
let spick: { sel: number } | null = null;
function srcItems(): { label: string; key: string; corked: boolean }[] {
  const seen = new Set<string>(), out = [{ label: "all apps", key: "*", corked: false }];
  for (const a of chainApps()) { const k = a.app.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ label: a.app, key: k, corked: a.corked }); } }
  for (const k of src.apps) if (!seen.has(k)) { seen.add(k); out.push({ label: k, key: k, corked: true }); } // chosen but not playing now
  return out;
}
function closeSrc(): void { spick = null; pickerEl.classList.remove("on"); hideTip(); }
function renderSrcPicker(): void {
  if (!spick) return;
  const items = srcItems();
  spick.sel = clamp(spick.sel, 0, items.length - 1);
  const mark = (k: string): string => (k === "*" ? (src.mode === "all" ? "● " : "· ") : !src.apps.includes(k) ? "· " : src.mode === "only" ? "● " : "✕ ");
  pickerEl.innerHTML = `<div class="hd">sources · enter listen to · x leave out · esc</div>` +
    items.map((it, i) => `<div data-s="${i}" class="${i === spick!.sel ? "sel" : ""}${it.corked ? " used" : ""}">${mark(it.key)}${esc(it.label)}${it.corked ? "<i> ·paused</i>" : ""}</div>`).join("");
  pickerEl.classList.add("on");
  const w = pickerEl.offsetWidth, r = laneEl.getBoundingClientRect();
  pickerEl.style.left = `${Math.max(2, innerWidth - w - 4)}px`; pickerEl.style.top = `${r.bottom + 2}px`;
  showTip(src.mode === "all" ? "listening to everything on the tap" : src.mode === "only" ? `listening only to ${src.apps.join(", ")}` : `listening to all apps but ${src.apps.join(", ")}`,
    innerWidth - w - 330, r.bottom + 30);
}
function srcToggle(i: number, leaveOut: boolean): void {
  const it = srcItems()[i];
  if (!it) return;
  if (it.key === "*") src = { mode: "all", apps: [] };
  else {
    const mode = leaveOut ? "except" : "only";
    if (src.mode !== mode) src = { mode, apps: [] };
    src.apps = src.apps.includes(it.key) ? src.apps.filter((k) => k !== it.key) : [...src.apps, it.key];
    if (!src.apps.length) src = { mode: "all", apps: [] };
  }
  restartSource(); saveLayouts(); renderSrcPicker();
}
pickerEl.addEventListener("mousedown", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-i], [data-s]");
  e.preventDefault();
  if (el?.dataset.s != null) srcToggle(Number(el.dataset.s), e.shiftKey);
  else if (el?.dataset.i != null) choosePick(Number(el.dataset.i));
});
addEventListener("mousedown", (e) => {
  if (pickerEl.contains(e.target as Node)) return;
  if (pick) closePicker();
  if (spick) closeSrc();
});
// drag a module onto another to reorder (left / right half = before / after); double-click to swap it
let dragId = "";
const clearDrop = (): void => { for (const d of MOD_DEFS) d.el.classList.remove("drop-before", "drop-after"); };
for (const d of MOD_DEFS) {
  d.el.draggable = true;
  d.el.addEventListener("dragstart", (e) => { dragId = d.id; d.el.classList.add("dragging"); hideTip(); e.dataTransfer?.setData("text/plain", d.id); });
  d.el.addEventListener("dragend", () => { d.el.classList.remove("dragging"); clearDrop(); dragId = ""; });
  d.el.addEventListener("dragover", (e) => {
    if (!dragId || dragId === d.id) return;
    e.preventDefault();
    const r = d.el.getBoundingClientRect(), cls = e.clientX > r.left + r.width / 2 ? "drop-after" : "drop-before";
    if (!d.el.classList.contains(cls)) { clearDrop(); d.el.classList.add(cls); }
  });
  d.el.addEventListener("drop", (e) => { e.preventDefault(); const after = d.el.classList.contains("drop-after"); clearDrop(); moveSlot(dragId, d.id, after); });
  d.el.addEventListener("dblclick", () => {
    const i = slots().findIndex((x) => x.id === d.id);
    if (i >= 0) { focus = shownIds().indexOf(d.id); applyMods(); openPicker("swap", i); }
  });
}
function copyCard(): void {
  const s = S, n = nowP;
  if (!s) return;
  const card = `${n.title ?? "?"} — ${n.artist ?? "?"} | I ${fmt(s.I)} LUFS (${tap}${gainDb ? `, vol comp ${sgn(gainDb)} dB` : ""}) | TP ${fmt(s.TPmax)} dBTP | LRA ${fmt(s.LRA)} LU | PLR ${fmt(s.PLR)} | PSR ${fmt(accMean("PSR"))} | DR ${fin(s.DR) ? Math.round(s.DR) : "–"} | ${fin(s.bpm) ? s.bpm : "–"} BPM | ${s.key || "–"} (${s.camelot || "–"}) | ${fmt(s.centroid, 0)} Hz centroid | side ${fmt(s.side * 100, 0)}%`;
  navigator.clipboard.writeText(card).then(() => showTip("copied track card", innerWidth / 2, 40), () => showTip("clipboard blocked", innerWidth / 2, 40));
  setTimeout(hideTip, 1500);
}
const HELP = `<b>audio-hud</b>  measured on the audio clock in a worker · every number names its tap

<b>keys</b>
n      nerd: visuals → numbers → numbers + visuals
h / l  focus a module     j / k  deeper / shallower
?      this help          Esc    back to glance
a      tap: pre-EE ↔ post-EE      c  copy a track card
f      sources: one app, several, or all but some
, / .  beat offset −/+ 5 ms       space  pause
p · t · [ ]  palette · tilt · gain     r  reset stats

<b>layout</b>  (saved to ~/.config/audio-hud/layout.json)
1–4    switch layout: mix · theory · groove · everything
s      swap the focused visualizer (or double-click it)
H / L  move it left / right (or drag it onto another)
+ / x  add a visualizer after it / remove it
< / >  narrower / wider      o  only in nerd mode
R      reset this layout

<b>visualizers</b>
spectrogram · stereo radar · loudness · rhythm · tone
balance · stereo width · harmony · track radar · chain
chord functions  roman numerals coloured by job: tonic
                 subdominant · dominant · borrowed; named
                 loops (王道進行, 丸サ進行, Axis, ii–V–I…)
scale · mode     12 degrees above the tonic, mode outlined,
                 its colour note lit (Dorian = raised 6th)
rhythm necklace  one bar per layer on a circle: low · mid ·
                 high; clave, tresillo, dembow, E(k,n)
hover anything for its value and what it means`;
helpEl.innerHTML = HELP.replace("hover anything for its value and what it means", "hover anything for its value and what it means · right-click for every control");

// ---------- right-click menu: every control for mouse users, each item showing its key so it also teaches the keys ----------
type MI = { label: string; key?: string; on?: boolean; act: () => void };
const ctxEl = $<HTMLDivElement>("ctx");
let ctxOpen = false, ctxItems: MI[] = [];
function closeCtx(): void { ctxOpen = false; ctxEl.classList.remove("on"); }
const withFocus = (id: string, k: string): void => { focus = shownIds().indexOf(id); applyMods(); doKey(k); };
function openCtx(x: number, y: number, id: string | null): void {
  const cols: [string, MI[]][] = [];
  cols.push(["view", [
    { label: "visuals", key: "n", on: nerdLvl === 0, act: () => { while (nerdLvl !== 0) doKey("n"); } },
    { label: "numbers", key: "n", on: nerdLvl === 1, act: () => { while (nerdLvl !== 1) doKey("n"); } },
    { label: "numbers + visuals", key: "n", on: nerdLvl === 2, act: () => { while (nerdLvl !== 2) doKey("n"); } },
    { label: "help · all keys", key: "?", act: () => doKey("?") },
  ]]);
  cols.push(["layout", [
    ...layouts.map((l, i) => ({ label: l.name, key: String(i + 1), on: i === cur, act: () => doKey(String(i + 1)) })),
    { label: "add visualizer…", key: "+", act: () => (id ? withFocus(id, "+") : doKey("+")) },
    { label: "reset this layout", key: "R", act: () => doKey("R") },
  ]]);
  if (id && DEF[id]) {
    const sl = slots().find((x) => x.id === id), d = depth[id] ?? 0;
    const views: MI[] = maxDepth(id) ? [
      { label: "glance", on: d === 0, act: () => { depth[id] = 0; applyMods(); } },
      ...(id !== "spec" ? [{ label: "numbers", on: d === 1, act: () => { depth[id] = 1; applyMods(); } }] : []),
      { label: "wide", on: d === 2, act: () => { depth[id] = 2; applyMods(); } },
    ] : [];
    cols.push([DEF[id].title, [
      { label: "swap for…", key: "s", act: () => withFocus(id, "s") },
      { label: "move left", key: "H", act: () => withFocus(id, "H") },
      { label: "move right", key: "L", act: () => withFocus(id, "L") },
      ...(DEF[id].square ? [] : [{ label: "wider", key: ">", act: () => withFocus(id, ">") }, { label: "narrower", key: "<", act: () => withFocus(id, "<") }]),
      ...views,
      { label: "only in nerd mode", key: "o", on: !!sl?.nerd, act: () => withFocus(id, "o") },
      { label: "remove", key: "x", act: () => withFocus(id, "x") },
    ]]);
  }
  const linux = !!chain?.graph;
  cols.push(["audio", [
    { label: `sources: ${src.mode === "all" ? "all apps" : src.mode === "only" ? `only ${src.apps.join("+")}` : `all − ${src.apps.join(",")}`}…`, key: "f", act: () => doKey("f") },
    ...(linux && src.mode === "all" ? [{ label: tap === "track" ? "tap: before Easy Effects" : "tap: after Easy Effects", key: "a", act: () => doKey("a") }] : []),
    { label: `palette: ${palName}`, key: "p", act: () => doKey("p") },
    { label: tilt ? "tilt: pink-flat" : "tilt: per Hz", key: "t", act: () => doKey("t") },
    { label: `gain ${sgn(gain, 0)} dB · +6`, key: "]", act: () => doKey("]") },
    { label: "gain −6", key: "[", act: () => doKey("[") },
    { label: paused ? "resume" : "pause", key: "space", act: () => doKey(" ") },
    { label: "reset track stats", key: "r", act: () => doKey("r") },
    { label: "copy track card", key: "c", act: () => doKey("c") },
  ]]);
  ctxItems = [];
  ctxEl.innerHTML = cols.map(([title, items]) => `<div class="col"><div class="hd">${esc(title)}</div>` + items.map((it) => {
    ctxItems.push(it);
    return `<div class="it" data-c="${ctxItems.length - 1}">${it.on != null ? (it.on ? "● " : "○ ") : ""}${esc(it.label)}${it.key ? `<i>${esc(it.key)}</i>` : ""}</div>`;
  }).join("") + "</div>").join("");
  hideTip(); closePicker(); closeSrc();
  ctxEl.classList.add("on"); ctxOpen = true;
  const w = ctxEl.offsetWidth, h = ctxEl.offsetHeight;
  ctxEl.style.left = `${clamp(x, 2, Math.max(2, innerWidth - w - 2))}px`;
  ctxEl.style.top = `${clamp(y, 2, Math.max(2, innerHeight - h - 2))}px`;
}
addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const m = (e.target as HTMLElement).closest<HTMLElement>(".mod");
  openCtx(e.clientX, e.clientY, m?.dataset.m ?? null);
});
ctxEl.addEventListener("mousedown", (e) => {
  e.preventDefault(); e.stopPropagation();
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-c]");
  if (!el) return;
  const it = ctxItems[Number(el.dataset.c)];
  closeCtx();
  it?.act();
});
addEventListener("mousedown", (e) => { if (ctxOpen && !ctxEl.contains(e.target as Node)) closeCtx(); });

// every action, from the keyboard or the right-click menu (returns true when the key was used)
function doKey(k: string): boolean {
  if (ctxOpen) { closeCtx(); if (k === "Escape") return true; }
  if (spick) { // source picker grid
    const n = srcItems().length, mv = (d: number): void => { spick!.sel = (spick!.sel + d + n) % n; renderSrcPicker(); };
    if (k === "Escape" || k === "f") closeSrc();
    else if (k === "Enter" || k === " ") srcToggle(spick.sel, false);
    else if (k === "x") srcToggle(spick.sel, true);
    else if (k === "l" || k === "ArrowRight") mv(1);
    else if (k === "h" || k === "ArrowLeft") mv(-1);
    else if (k === "j" || k === "ArrowDown") mv(PICK_COLS);
    else if (k === "k" || k === "ArrowUp") mv(-PICK_COLS);
    return true;
  }
  if (k === "f") { spick = { sel: 0 }; renderSrcPicker(); return false; }
  if (pick) { // picker grid
    const n = MOD_DEFS.length, mv = (d: number): void => { pick!.sel = (pick!.sel + d + n) % n; renderPicker(); };
    if (k === "Escape" || k === "s") closePicker();
    else if (k === "Enter" || k === " ") choosePick(pick.sel);
    else if (k === "l" || k === "ArrowRight") mv(1);
    else if (k === "h" || k === "ArrowLeft") mv(-1);
    else if (k === "j" || k === "ArrowDown") mv(PICK_COLS);
    else if (k === "k" || k === "ArrowUp") mv(-PICK_COLS);
    return true;
  }
  if (k === "?") { helpOn = !helpOn; helpEl.classList.toggle("on", helpOn); return false; }
  if (k === "Escape") { for (const d of MOD_DEFS) depth[d.id] = 0; focus = -1; helpOn = false; helpEl.classList.remove("on"); applyMods(); return false; }
  if (k === "n") {
    nerdLvl = (nerdLvl + 1) % 3; nerd = nerdLvl > 0; full = nerdLvl === 2; store.set("nerd", String(nerdLvl));
    worker.postMessage({ t: "heard", on: nerd }); if (!nerd) ee = null;
    focus = Math.min(focus, shownIds().length - 1);
    applyMods(); return false;
  }
  if (k >= "1" && k <= "4") { // switch layout
    cur = Number(k) - 1; focus = -1; edited();
    showTip(`layout ${k}: ${layouts[cur].name}`, innerWidth / 2, 40); setTimeout(() => { if (!pick) hideTip(); }, 1200);
    return false;
  }
  if (k === "h" || k === "l") { const n = shownIds().length; focus = focus < 0 ? (k === "l" ? 0 : n - 1) : (focus + (k === "l" ? 1 : n - 1)) % n; applyMods(); return false; }
  if (k === "H" || k === "L") { moveFocused(k === "L" ? 1 : -1); return false; }
  if ((k === "j" || k === "k") && focus >= 0) {
    const m = shownIds()[focus];
    depth[m] = clamp((depth[m] ?? 0) + (k === "j" ? 1 : -1), 0, maxDepth(m));
    if (m === "spec" && depth[m] === 1) depth[m] = k === "j" ? 2 : 0; // spectrogram: glance or wide
    applyMods(); return false;
  }
  if (k === "s") { const i = focusedSlot(); openPicker("swap", i >= 0 ? i : 0); return false; }
  if (k === "+" || k === "=") { const i = focusedSlot(); openPicker("add", i >= 0 ? i : slots().length - 1); return false; }
  if (k === "x" && focus >= 0) {
    const i = focusedSlot();
    if (i >= 0 && slots().length > 1) { slots().splice(i, 1); focus = Math.min(focus, shownIds().length - 1); edited(); }
    return false;
  }
  if ((k === "<" || k === ">") && focus >= 0) {
    const sl = slots()[focusedSlot()];
    if (sl) { sl.w = clamp(+(sl.w * (k === ">" ? 1.2 : 1 / 1.2)).toFixed(3), 0.3, 4); edited(); }
    return false;
  }
  if (k === "o" && focus >= 0) { // this slot only in nerd mode (or always)
    const sl = slots()[focusedSlot()];
    if (sl) { if (sl.nerd) delete sl.nerd; else sl.nerd = true; if (!nerd) focus = -1; edited(); }
    return false;
  }
  if (k === "R") { layouts[cur] = DEFAULT_LAYOUTS()[cur]; focus = -1; edited(); return false; }
  if (k === "c") { copyCard(); return false; }
  if (k === "," || k === ".") { offsetMs += k === "." ? 5 : -5; store.set("offset", String(offsetMs)); if (tempo) beatWall += k === "." ? 5 : -5; return false; }
  if (k === "a") {
    if (src.mode !== "all") { showTip("an app source is always before Easy Effects · f to change sources", innerWidth / 2, 40); setTimeout(hideTip, 1500); return false; }
    tap = tap === "track" ? "heard" : "track"; store.set("tap", tap);
    restartSource(); return false;
  }
  if (k === "p") { const nm = PAL_NAMES[(PAL_NAMES.indexOf(palName) + 1) % PAL_NAMES.length]; store.set(palKey(), nm); setPalette(nm); redrawSpec(); }
  else if (k === "t") { tilt = !tilt; store.set("tilt", tilt ? "1" : "0"); redrawSpec(); }
  else if (k === "]" || k === "[") { gain += k === "]" ? 6 : -6; store.set("gain", String(gain)); redrawSpec(); }
  else if (k === "r") { worker.postMessage({ t: "reset" }); acc = {}; }
  else if (k === " ") { paused = !paused; worker.postMessage({ t: "pause", on: paused }); return true; }
  return false;
}
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (doKey(e.key)) e.preventDefault();
});

// ---------- theme polling ----------
let themeText = "";
function resolveTheme(): void {
  let d: { ghostty?: { schemes?: Record<string, Theme> } | null; app?: Theme } = {};
  try { d = JSON.parse(themeText || "{}"); } catch { /* keep defaults */ }
  const sch = d.ghostty?.schemes, dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const g = sch ? (sch.single ?? (dark ? sch.dark : sch.light) ?? Object.values(sch)[0]) : undefined;
  followGhostty = !!g;
  const use = g ?? d.app ?? {};
  const saved = store.get(palKey()) ?? "";
  palName = PAL_NAMES.includes(saved) ? saved : "theme";
  applyTheme(use);
}
async function pollTheme(): Promise<void> {
  try { const txt = await (await fetch("/theme")).text(); if (txt !== themeText) { themeText = txt; resolveTheme(); } } catch { /* server restarting */ }
}

// ---------- loop: FAST_FPS/SLOW_FPS while the window is visible (focus doesn't matter), ~nothing when hidden, 4 fps idle, stopped off screen ----------
let lastRender = 0, lastLane = 0, lastSlow = 0, lastFull = 0, radarAt = 0;
// off screen (KWin: another desktop and Simple Grid closed) the loop stops outright; the worker and the
// spectrogram history keep running, and the first frame back catches up. Unknown (no KWin) = on screen.
let onScreen = true, looping = true;
function setOnScreen(on: boolean): void {
  onScreen = on;
  if (on && !looping) { looping = true; if (S) updateText(); markAll(); requestAnimationFrame(frame); }
}
// the pointer or focus here means it's seen, whatever KWin last said (a window moved between desktops sends no switch)
for (const ev of ["pointermove", "focus"]) addEventListener(ev, () => { if (!onScreen) setOnScreen(true); });
const idle = (): boolean => performance.now() - lastLevelLoud > 1500 && !playing();
function frame(ts: number): void {
  if (!onScreen) { looping = false; return; }
  requestAnimationFrame(frame);
  // the gates sit 1 ms short of the target so vsync jitter doesn't skip a frame
  const gate = idle() ? IDLE_MS : document.visibilityState === "visible" ? 1000 / FAST_FPS - 1 : HIDDEN_MS - 1;
  if (ts - lastRender < gate) return;
  const dt = Math.min(0.25, (ts - lastRender) / 1000);
  lastRender = ts;
  const mv = glideViews(dt);
  if (mv.tone) mark("tone");
  if (mv.bal) mark("bal");
  if (mv.stereo) mark("stereo");
  if (playing()) { // clocks: these move between data updates
    if (fin(barWall) && fin(barMs)) mark("neck");
    if (tempo && fin(tempo.period) && fin(beatWall)) mark("rhythm");
    if (S?.timeline?.length) mark("func"); // the live chord grows
  }
  if (ts - lastFull >= 1000) { lastFull = ts; markAll(); }
  const on = new Set(shownIds()); // only what the layout shows (hidden spectrogram history keeps filling)
  let drew = false;
  if (!paused && on.has("spec") && pending) { drawSpecNew(); drew = true; }
  // canvases: dirty ones redraw, moving ones at most FAST_FPS, the rest at most SLOW_FPS; faces are text and update with the stats
  const slow = ts - lastSlow >= 1000 / SLOW_FPS - 1;
  const want = (m: string, isSlow = false): boolean => {
    if (!dirty.has(m) || (isSlow && !slow) || !on.has(m) || (m !== "radar" && arrMode(TILE[m]) === "num")) return false;
    dirty.delete(m); drew = true; return true;
  };
  if (!paused && want("radar")) { drawRadar(Math.min(0.25, (ts - radarAt) / 1000)); radarAt = ts; }
  if (want("rhythm")) drawRhythm(ts);
  if (want("stereo")) drawStereo();
  if (want("neck")) drawNeck(ts);
  if (want("loud", true)) drawLoud();
  if (want("tone", true)) drawTone();
  if (want("bal", true)) drawBalance();
  if (want("harm", true)) drawHarmony();
  if (want("func", true)) drawFunc();
  if (want("scale", true)) drawScale();
  if (want("track", true)) drawTrack();
  if (want("chain", true)) drawChain();
  if (slow) lastSlow = ts;
  for (const m of CANVASES) if (!on.has(m)) dirty.delete(m); // hidden: layout() marks everything when they come back
  if (ts - lastLane > 100) { lastLane = ts; drawLane(); drew = true; }
  if (drew) { fpsN++; if (ts - fpsAt >= 1000) { fps = fpsN; fpsN = 0; fpsAt = ts; } }
}

// library-median balance ticks need per-band medians: computed lazily from /library when it carries `bal`
async function refreshLibBal(): Promise<void> {
  await fetchLibrary();
  const med = (a: number[] | undefined): number => (a && a.length ? a[Math.floor(a.length / 2)] : NaN);
  const f = library.fields ?? {};
  const v = BAL.map((_, b) => med(f[`bal${b}`]));
  libBalCache = { n: library.n, v: v.some(fin) ? v : null };
}

// Windows: our lane is the title bar (the server 404s /win elsewhere)
const winCmd = (cmd: string): void => { void fetch(`/win?cmd=${cmd}`, { method: "POST" }).catch(() => {}); };
void fetch("/win").then((r) => {
  if (!r.ok) return;
  appEl.classList.add("winui");
  winCmd("clip");
  laneEl.addEventListener("mousedown", (e) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || t.closest("#lTitle, #lArtist, #winctl")) return; // the song title stays selectable
    winCmd("drag");
  });
  laneEl.addEventListener("dblclick", (e) => { if (!(e.target as HTMLElement).closest("#lTitle, #lArtist, #winctl")) winCmd("max"); });
  $("winctl").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-w]"); if (b) winCmd(b.dataset.w!); });
}).catch(() => {});

if (EMBED) appEl.classList.add("embed");
applyTheme(APP_DEFAULT);
ready = true;
applyMods();
void loadLayouts();
const ro = new ResizeObserver(queueLayout);
ro.observe(mainEl);
for (const el of document.querySelectorAll<HTMLElement>(".mod")) ro.observe(el);
ro.observe($("laneWave"));
// a tile's canvas also shrinks without its .mod changing (its h3/.nums text arrives or wraps after the first
// layout): watch the canvases too, or the bitmap keeps the old height and every draw is squashed into the box
for (const t of TILES) ro.observe(t.cv);
layout();
void pollTheme();
setInterval(pollTheme, 2000);
connectEvents();
void refreshLibBal();
requestAnimationFrame(frame);
