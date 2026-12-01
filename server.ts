// audio-hud server: streams a sink's monitor (pw-record, raw f32 stereo 48k) to the page,
// publishes MPRIS "now" + PipeWire "chain" over SSE, keeps a play log in sqlite.
// node: built-ins only. The .ts files are type-stripped on request, so there is no build step.
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import { spawn, execFile } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, statSync, readdirSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { homedir } from "node:os";
import { DatabaseSync } from "node:sqlite";

const PORT = Number(process.env.PORT ?? 7787);
// Windows: win\hudcap.exe (WASAPI) replaces pw-record + pactl, win\media.ps1 (system media controls) replaces MPRIS
const WIN = process.platform === "win32";
const dir = import.meta.dirname;
const PLAYER = "org.mpris.MediaPlayer2.spotify";

// ---------- helpers ----------
const run = (cmd: string, args: string[], timeout = 4000): Promise<string> =>
  new Promise((resolve) => {
    try {
      execFile(cmd, args, { encoding: "utf8", timeout, maxBuffer: 16 << 20 }, (err, out) => resolve(err ? "" : String(out)));
    } catch { resolve(""); }
  });
const json = (s: string): any => { try { return JSON.parse(s); } catch { return null; } };
const readJson = (p: string): unknown => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };

type Obj = Record<string, any>;
const listSinks = async (): Promise<Obj[]> => { const j = json(await run("pactl", ["-f", "json", "list", "sinks"])); return Array.isArray(j) ? j : []; };
const getDefaultSink = async (): Promise<string> => (await run("pactl", ["get-default-sink"])).trim();

// settings metadata: clock.quantum / clock.rate / allowed rates
const parseSettings = (s: string): { quantum: number; rate: number; allowed: number[] } => {
  const get = (k: string): string | null => { const m = s.match(new RegExp(`key:'${k.replace(/\./g, "\\.")}' value:'([^']*)'`)); return m ? m[1] : null; };
  const q = Number(get("clock.quantum")), r = Number(get("clock.rate"));
  const allowed = (get("clock.allowed-rates") ?? "").match(/\d+/g)?.map(Number) ?? [];
  return { quantum: q > 0 ? q : 1024, rate: r > 0 ? r : 48000, allowed };
};
// read once at startup: the latency pw-record asks for must equal the graph quantum, so the HUD never moves it
let defaultQuantum = 1024;
defaultQuantum = parseSettings(await run("pw-metadata", ["-n", "settings", "0"])).quantum;

// ---------- sqlite ----------
const dataDir = WIN ? `${process.env.LOCALAPPDATA}\\audio-hud` : `${process.env.XDG_DATA_HOME || `${homedir()}/.local/share`}/audio-hud`;
let db: DatabaseSync | null = null;
try {
  mkdirSync(dataDir, { recursive: true });
  db = new DatabaseSync(`${dataDir}/tracks.db`);
  db.exec("CREATE TABLE IF NOT EXISTS tracks(id INTEGER PRIMARY KEY, trackid TEXT, title TEXT, artist TEXT, played_at INTEGER, summary TEXT, lane TEXT)");
} catch (e) { console.error("audio-hud: sqlite unavailable", e); }

// layouts (which visualizers, in what order, how wide): a plain JSON file you can also edit by hand
const CONF_DIR = WIN ? `${process.env.APPDATA}\\audio-hud` : `${process.env.XDG_CONFIG_HOME || `${homedir()}/.config`}/audio-hud`;
const LIB_FIELDS = ["I", "LRA", "TP", "PLR", "PSR", "DR", "bpm", "centroid", "slope", "side", "onsetRate", "low",
  "bal0", "bal1", "bal2", "bal3", "bal4", "bal5", "bal6", "bal7"];

// ---------- SSE ----------
const clients = new Set<ServerResponse>();
let lastNow = "", lastChain = "";
const sse = (res: ServerResponse, ev: string, data: string): void => { try { res.write(`event: ${ev}\ndata: ${data}\n\n`); } catch { /* gone */ } };
const broadcast = (ev: string, data: string): void => { for (const c of clients) sse(c, ev, data); };
setInterval(() => { for (const c of clients) { try { c.write(": ping\n\n"); } catch { /* gone */ } } }, 15000).unref();

// ---------- MPRIS ----------
const stoppedNow = (): Obj => ({ status: "Stopped", at: Date.now() });
const unwrap = (v: any): any => (v && typeof v === "object" && "data" in v ? v.data : v);
async function readNow(): Promise<Obj> {
  if (WIN) return winNow ?? stoppedNow();
  const out = await run("busctl", ["--user", "--json=short", "call", PLAYER, "/org/mpris/MediaPlayer2",
    "org.freedesktop.DBus.Properties", "GetAll", "s", "org.mpris.MediaPlayer2.Player"]);
  const j = json(out);
  const props = j?.data?.[0];
  if (!props || typeof props !== "object") return stoppedNow();
  const md = unwrap(props.Metadata) ?? {};
  const str = (k: string): string => { const v = unwrap(md[k]); return typeof v === "string" ? v : ""; };
  const art = unwrap(md["xesam:artist"]);
  const len = Number(unwrap(md["mpris:length"]));
  const pos = Number(unwrap(props.Position));
  return {
    player: "spotify",
    status: String(unwrap(props.PlaybackStatus) ?? "Stopped"),
    trackid: str("mpris:trackid"),
    title: str("xesam:title"),
    artist: Array.isArray(art) ? art.join(", ") : typeof art === "string" ? art : "",
    album: str("xesam:album"),
    length: Number.isFinite(len) ? len / 1e6 : 0,
    position: Number.isFinite(pos) ? pos / 1e6 : 0,
    at: Date.now(),
    art: str("mpris:artUrl"),
  };
}
let refreshTimer: NodeJS.Timeout | null = null;
let refreshing = false;
const key = (n: Obj): string => JSON.stringify({ ...n, at: 0, position: n.status === "Playing" ? 0 : n.position });
async function refreshNow(force = false): Promise<void> {
  if (refreshing) return;
  refreshing = true;
  try {
    const n = await readNow();
    const k = key(n);
    if (force || k !== key(json(lastNow) ?? {}) || !lastNow) { lastNow = JSON.stringify(n); broadcast("now", lastNow); }
    else lastNow = JSON.stringify(n);
  } catch { /* ignore */ } finally { refreshing = false; }
}
const scheduleRefresh = (): void => { if (refreshTimer) return; refreshTimer = setTimeout(() => { refreshTimer = null; void refreshNow(true); }, 50); };
function watchMpris(): void {
  let p;
  try {
    p = spawn("gdbus", ["monitor", "--session", "--dest", PLAYER, "--object-path", "/org/mpris/MediaPlayer2"], { stdio: ["ignore", "pipe", "ignore"] });
  } catch { setTimeout(watchMpris, 3000); return; }
  let buf = "";
  p.stdout.on("data", (d: Buffer) => {
    buf += d.toString();
    const lines = buf.split("\n"); buf = lines.pop() ?? "";
    if (lines.some((l) => /PropertiesChanged|Seeked/.test(l))) scheduleRefresh();
  });
  let respawned = false;
  const again = (): void => { if (respawned) return; respawned = true; scheduleRefresh(); setTimeout(watchMpris, 3000); };
  p.on("exit", again); p.on("error", again);
}
// ---------- KWin: is the HUD window on screen? (its desktop is current, or Simple Grid is up) ----------
// Pushed to the page as `vis`; the page stops drawing while it's false. Unknown (no KWin) stays visible.
let hudOnDesk = true, gridOn = new Set<string>(), lastVis = "";
const visState = (): string => JSON.stringify({ on: hudOnDesk || gridOn.size > 0 });
const pushVis = (): void => { const v = visState(); if (v !== lastVis) { lastVis = v; broadcast("vis", v); } };
const kwin = async (path: string, iface: string, method: string, sig: string, ...args: string[]): Promise<any> =>
  json(await run("busctl", ["--user", "--json=short", "call", "org.kde.KWin", path, iface, method, sig, ...args], 2000))?.data?.[0];
let hudUuid = "", deskTimer: NodeJS.Timeout | null = null;
async function checkDesk(): Promise<void> {
  const cur = String((await kwin("/VirtualDesktopManager", "org.freedesktop.DBus.Properties", "Get", "ss", "org.kde.KWin.VirtualDesktopManager", "current"))?.data ?? "");
  if (!cur) return; // not KWin: leave it visible
  const info = async (u: string): Promise<Obj | null> => {
    const d = u ? await kwin("/KWin", "org.kde.KWin", "getWindowInfo", "s", u) : null;
    return d && String(d.resourceClass?.data ?? "").startsWith("chrome-127.0.0.1") ? d : null;
  };
  let w = await info(hudUuid);
  if (!w) { // find it again: the window runner lists windows by caption ("audio-hud" = the page title)
    hudUuid = "";
    for (const m of (await kwin("/WindowsRunner", "org.kde.krunner1", "Match", "s", "audio-hud")) ?? []) {
      const u = String(m[0]).replace(/^\d+_/, "");
      if ((w = await info(u))) { hudUuid = u; break; }
    }
  }
  if (!w) return;
  const desks: string[] = w.desktops?.data ?? [];
  hudOnDesk = !w.minimized?.data && (desks.length === 0 || desks.includes(cur)); // [] = on all desktops
  pushVis();
}
const scheduleDesk = (): void => { if (deskTimer) clearTimeout(deskTimer); deskTimer = setTimeout(() => { deskTimer = null; void checkDesk(); }, 30); };
function watchDesk(): void {
  let p;
  try { p = spawn("gdbus", ["monitor", "--session", "--dest", "org.kde.KWin", "--object-path", "/VirtualDesktopManager"], { stdio: ["ignore", "pipe", "ignore"] }); }
  catch { return; }
  let buf = "";
  p.stdout.on("data", (d: Buffer) => {
    buf += d.toString();
    const ls = buf.split("\n"); buf = ls.pop() ?? "";
    if (ls.some((l) => /currentChanged/.test(l))) scheduleDesk();
  });
  let respawned = false;
  const again = (): void => { if (respawned) return; respawned = true; setTimeout(watchDesk, 3000); };
  p.on("exit", again); p.on("error", again);
}
// ---------- Windows: now playing (media.ps1) and device + apps (hudcap apps), both one JSON line per second ----------
const HUDCAP = `${dir}\\win\\hudcap.exe`;
let winNow: Obj | null = null, winApps: Obj[] = [], winDevice = "", winRate = 0;
let clipProc: import("node:child_process").ChildProcess | null = null;
function lines(cmd: string, args: string[], onLine: (j: Obj) => void): void {
  let p;
  try { p = spawn(cmd, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true }); } catch { setTimeout(() => lines(cmd, args, onLine), 3000); return; }
  let buf = "";
  p.stdout.on("data", (d: Buffer) => {
    buf += d.toString("utf8");
    const ls = buf.split("\n"); buf = ls.pop() ?? "";
    for (const l of ls) { const j = json(l.trim()); if (j) onLine(j); }
  });
  let again = false;
  const restart = (): void => { if (again) return; again = true; setTimeout(() => lines(cmd, args, onLine), 3000); };
  p.on("exit", restart); p.on("error", restart);
}
function winChain(): void {
  const spot = winApps.find((a) => /spotify/i.test(String(a.app)));
  const chain = {
    // Windows session volume isn't Spotify's own slider, so no volume compensation here (volumeDb null)
    stream: spot ? { app: spot.app, format: "float32le", rate: winRate, channels: 2, volumePct: Math.round(Number(spot.volume) * 100), volumeDb: null,
      corked: !spot.active, sink: winDevice, others: winApps.filter((a) => a !== spot && a.active).map((a) => a.app) } : null,
    apps: winApps.map((a) => ({ app: a.app, node: String(a.app).toLowerCase(), corked: !a.active, volumeDb: null, pid: a.pid })),
    graph: null,
    sink: { name: winDevice, desc: winDevice, format: "float32le", rate: winRate, latencyMs: null, xruns: 0 },
    ee: { present: false, running: false, bypass: null, preset: null, plugins: [], source: null, active: false, state: "off" },
  };
  const t = JSON.stringify(chain);
  if (t !== lastChain) { lastChain = t; broadcast("chain", t); }
}
if (WIN) {
  lines("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", `${dir}\\win\\media.ps1`], (j) => {
    const n = { player: "spotify", ...j, at: Date.now() };
    const changed = key(n) !== key(winNow ?? {});
    winNow = n;
    if (changed) scheduleRefresh();
  });
  lines(HUDCAP, ["apps"], (j) => { winDevice = String(j.device ?? ""); winRate = Number(j.rate) || 0; winApps = Array.isArray(j.apps) ? j.apps : []; winChain(); });
} else { watchMpris(); watchDesk(); void checkDesk(); }
void refreshNow(true);
setInterval(() => { void refreshNow(true); }, 5000).unref();

// ---------- Easy Effects: running? globally bypassed? what is in the output stack, which plugins are on? ----------
// states: off (not running) · bypassed (global) · empty (no plugins) · all bypassed (every plugin off) · active
const EE_DB = process.env.EE_DB || `${homedir()}/.config/easyeffects/db`;
const EE_PRESETS = process.env.EE_PRESETS || `${homedir()}/.local/share/easyeffects/output`;
let eeBypass: boolean | null = null, eeAsked = 0, eeRcMtime = -1, eeWasRunning = false;
const mtime = (p: string): number => { try { return statSync(p).mtimeMs; } catch { return 0; } };
const readText = (p: string): string => { try { return readFileSync(p, "utf8"); } catch { return ""; } };
async function readEE(sinks: Obj[]): Promise<Obj> {
  if (!sinks.some((s) => s.name === "easyeffects_sink")) { // never run `easyeffects` here: it would launch the app
    eeWasRunning = false; eeBypass = null;
    return { present: false, running: false, bypass: null, preset: null, plugins: [], source: null, active: false, state: "off" };
  }
  const rc = `${EE_DB}/easyeffectsrc`, m = mtime(rc);
  // the bypass query starts a Qt client (~0.2 s): only when EE (re)appears, its config file changed, or every 30 s
  if (!eeWasRunning || m !== eeRcMtime || Date.now() - eeAsked > 30000) {
    eeWasRunning = true; eeRcMtime = m; eeAsked = Date.now();
    const out = (await run("easyeffects", ["-b", "3"], 4000)).trim();
    eeBypass = out === "1" ? true : out === "2" ? false : null; // help: "1 to enable, 2 to disable"; the query answers in those terms
  }
  const preset = (readText(rc).match(/^lastLoadedOutputPreset=(.*)$/m) ?? [])[1]?.trim() || null;
  // per-plugin bypass: [soe][CamelName#n] groups holding bypass=true, across the plugin rc files
  const off = new Set<string>();
  try {
    for (const f of readdirSync(EE_DB)) {
      if (!f.endsWith("rc") || f === "easyeffectsrc") continue;
      let group = "";
      for (const line of readText(`${EE_DB}/${f}`).split("\n")) {
        const g = line.match(/^\[soe\]\[([A-Za-z]+)#(\d+)\]\s*$/);
        if (g) { group = `${g[1].toLowerCase()}#${g[2]}`; continue; }
        if (line.startsWith("[")) { group = ""; continue; }
        if (group && /^bypass=true\s*$/.test(line)) off.add(group);
      }
    }
  } catch { /* no db */ }
  // the stack: EE's plugin filter nodes in the graph when it exposes them, else the loaded preset's plugin order
  const nodes = (await run("pw-cli", ["ls", "Node"])).match(/node\.name = "ee_soe_[^"]+"/g) ?? [];
  let ids: string[] = nodes.map((n) => n.slice(13, -1).replace(/^ee_soe_/, "")).filter((n) => !/^(output_level|spectrum)$/.test(n));
  let source = "graph";
  if (!ids.length) {
    source = "preset";
    try { ids = preset ? JSON.parse(readText(`${EE_PRESETS}/${preset}.json`)).output?.plugins_order ?? [] : []; } catch { ids = []; }
  }
  const plugins = ids.map((id) => {
    const [base, n = "0"] = id.split("#");
    return { id, name: base, bypass: off.has(`${base.replace(/_/g, "").toLowerCase()}#${n}`) };
  });
  const live = plugins.filter((p) => !p.bypass).length;
  const state = eeBypass ? "bypassed" : !plugins.length ? "empty" : !live ? "all bypassed" : "active";
  return { present: true, running: true, bypass: eeBypass, preset, plugins, source, active: eeBypass !== true && live > 0, state };
}

// ---------- apps source: listen to chosen apps directly, as extra links next to their normal routing ----------
// The capture starts unconnected; every 2 s the wanted app output ports are linked into it (pw-link) and stale links
// removed, so streams that come, go or get recreated are followed. Nothing is rerouted: an output port fans out.
let appsTapN = 0;
function manageAppLinks(node: string, pick: (app: string, nodeName: string) => boolean, alive: () => boolean): void {
  const tick = async (): Promise<void> => {
    if (!alive()) return;
    try {
      const all = json(await run("pw-dump", [], 6000));
      if (Array.isArray(all)) {
        const nodes = new Map<number, Obj>(), ports: Obj[] = [], links: Obj[] = [];
        for (const o of all) {
          if (o.type === "PipeWire:Interface:Node") nodes.set(o.id, o.info?.props ?? {});
          else if (o.type === "PipeWire:Interface:Port") ports.push({ ...(o.info?.props ?? {}), id: o.id, dir: o.info?.direction });
          else if (o.type === "PipeWire:Interface:Link") links.push({ ...(o.info ?? {}), id: o.id });
        }
        const me = [...nodes].find(([, p]) => p["node.name"] === node)?.[0];
        if (me != null) {
          const myIn = (ch: string): number | undefined => ports.find((p) => p["node.id"] === me && p.dir === "input" && p["audio.channel"] === ch)?.id;
          const want = new Set<string>(); // "outPortId>inPortId"
          for (const [nid, p] of nodes) {
            const nn = String(p["node.name"] ?? "");
            if (p["media.class"] !== "Stream/Output/Audio" || /^(ee_|audio-hud)/.test(nn)) continue;
            if (!pick(String(p["application.name"] ?? ""), nn)) continue;
            for (const op of ports) {
              if (op["node.id"] !== nid || op.dir !== "output" || op["port.monitor"] === true || op["port.monitor"] === "true") continue;
              const ch = op["audio.channel"], to = ch === "MONO" ? ["FL", "FR"] : ch === "FL" || ch === "FR" ? [ch] : [];
              for (const t of to) { const ip = myIn(t); if (ip != null) want.add(`${op.id}>${ip}`); }
            }
          }
          const have = new Map<string, number>();
          for (const l of links) if (l["input-node-id"] === me) have.set(`${l["output-port-id"]}>${l["input-port-id"]}`, l.id);
          for (const k of want) if (!have.has(k)) { const [a, b] = k.split(">"); await run("pw-link", [a, b]); }
          for (const [k, id] of have) if (!want.has(k)) await run("pw-link", ["-d", String(id)]);
        }
      }
    } catch { /* graph changed mid-read: next tick */ }
    if (alive()) setTimeout(() => void tick(), 2000);
  };
  setTimeout(() => void tick(), 300);
}

// ---------- chain ----------
type Driver = { quant: number; rate: number; err: number };
let driverCache: { at: number; sink: string; v: Driver | null } = { at: 0, sink: "", v: null };
async function readDriver(sink: string): Promise<Driver | null> {
  if (driverCache.sink === sink && Date.now() - driverCache.at < 6000) return driverCache.v;
  const out = await run("pw-top", ["-b", "-n", "2"], 8000);
  // keep the last iteration only: it starts at the last header line
  const lines = out.split("\n");
  let start = 0;
  lines.forEach((l, i) => { if (/^\s*S\s+ID\s+QUANT/.test(l)) start = i; });
  let v: Driver | null = null;
  for (const l of lines.slice(start + 1)) {
    const c = l.trim().split(/\s+/);
    // S ID QUANT RATE WAIT BUSY W/Q B/Q ERR FORMAT NAME
    if (c.length < 9 || c[c.length - 1] !== sink || c[0] === "S" || /^[+=]$/.test(c[c.length - 2])) continue;
    v = { quant: Number(c[2]) || 0, rate: Number(c[3]) || 0, err: Number(c[8]) || 0 };
    break;
  }
  driverCache = { at: Date.now(), sink, v };
  return v;
}
let polling = false;
async function pollChain(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    const [inputsRaw, sinksRaw, defName, settingsRaw] = await Promise.all([
      run("pactl", ["-f", "json", "list", "sink-inputs"]), run("pactl", ["-f", "json", "list", "sinks"]),
      run("pactl", ["get-default-sink"]), run("pw-metadata", ["-n", "settings", "0"]),
    ]);
    const inputs: Obj[] = Array.isArray(json(inputsRaw)) ? json(inputsRaw) : [];
    const sinks: Obj[] = Array.isArray(json(sinksRaw)) ? json(sinksRaw) : [];
    const def = defName.trim();
    const st = parseSettings(settingsRaw);
    const drv = await readDriver(def);
    const si = inputs.find((i) => /spotify/i.test(String(i.properties?.["application.name"] ?? "")));
    let stream: Obj | null = null;
    if (si) {
      const spec = String(si.sample_specification ?? "");
      const m = spec.match(/^(\S+)\s+(\d+)ch\s+(\d+)Hz/);
      const vol = si.volume ? Object.values(si.volume as Obj)[0] as Obj : null;
      const pct = vol ? parseInt(String(vol.value_percent), 10) : NaN;
      const db = vol ? parseFloat(String(vol.db)) : NaN;
      const target = sinks.find((s) => s.index === si.sink);
      stream = {
        app: si.properties?.["application.name"] ?? "",
        format: m ? m[1] : spec, rate: m ? Number(m[3]) : 0, channels: m ? Number(m[2]) : 0,
        volumePct: Number.isFinite(pct) ? pct : null,
        volumeDb: Number.isFinite(db) ? db : (vol && Number(vol.value) === 0 ? -Infinity : null),
        corked: !!si.corked, sink: target?.name ?? null,
        // other apps playing into the same sink: they are mixed into the measurement (and compensation would be wrong)
        others: inputs.filter((i) => i !== si && !i.corked && i.sink === si.sink).map((i) => String(i.properties?.["application.name"] ?? "?")),
      };
      if (stream.volumeDb === -Infinity) stream.volumeDb = null;
    }
    const apps = inputs.filter((i) => !/^(ee_|audio-hud)/.test(String(i.properties?.["node.name"] ?? ""))).map((i) => {
      const v = i.volume ? Object.values(i.volume as Obj)[0] as Obj : null;
      return { app: String(i.properties?.["application.name"] ?? "?"), node: String(i.properties?.["node.name"] ?? ""),
        corked: !!i.corked, volumeDb: v ? parseFloat(String(v.db)) : null };
    });
    const ds = sinks.find((s) => s.name === def);
    const spec = String(ds?.sample_specification ?? "");
    const sm = spec.match(/^(\S+)\s+(\d+)ch\s+(\d+)Hz/);
    const quant = drv?.quant || st.quantum;
    const rate = drv?.rate || (sm ? Number(sm[3]) : st.rate);
    const chain = {
      stream, apps,
      graph: { rate: st.rate, quantum: quant, defaultQuantum: st.quantum, allowedRates: st.allowed },
      sink: { name: def, desc: ds?.description ?? "", format: sm ? sm[1] : spec, rate: sm ? Number(sm[3]) : rate,
        latencyMs: rate ? Math.round((quant / rate) * 10000) / 10 : null, xruns: drv?.err ?? 0 },
      ee: await readEE(sinks),
    };
    const s = JSON.stringify(chain);
    if (s !== lastChain) { lastChain = s; broadcast("chain", s); }
  } catch { /* ignore */ } finally { polling = false; }
}
if (!WIN) {
  void pollChain();
  setInterval(() => { void pollChain(); }, 2000).unref();
}

// ---------- http ----------
const allowedHosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const sendJson = (res: ServerResponse, code: number, body: unknown): void => {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};
const readBody = (req: import("node:http").IncomingMessage): Promise<string> =>
  new Promise((resolve) => {
    let b = ""; let n = 0;
    req.on("data", (d: Buffer) => { n += d.length; if (n < 8 << 20) b += d.toString(); });
    req.on("end", () => resolve(b)); req.on("error", () => resolve(""));
  });

async function handle(req: import("node:http").IncomingMessage, res: ServerResponse): Promise<void> {
  if (!allowedHosts.has(String(req.headers.host ?? ""))) { res.writeHead(403).end("forbidden"); return; }
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = url.pathname;
  if (p === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(readFileSync(`${dir}/index.html`));
  } else if (p === "/hud.js" || p === "/dsp.js" || p === "/worker.js") {
    let src: string;
    try { src = stripTypeScriptTypes(readFileSync(`${dir}/${p.slice(1, -3)}.ts`, "utf8")); }
    catch (e: any) { res.writeHead(e?.code === "ENOENT" ? 404 : 500, { "cache-control": "no-store" }).end(); return; }
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
    res.end(src);
  } else if (p === "/theme") {
    // huewire's scheme (it replaces ghostty_colour_sync; same JSON), else gcs's
    const cache = process.env.XDG_CACHE_HOME || `${homedir()}/.cache`;
    const ghostty = readJson(`${cache}/huewire/scheme.json`) ?? readJson(`${cache}/ghostty_colour_sync/scheme.json`);
    // Spotify's page (tui-hud extension, ~/_dot/spicetify-theme) reads the ANSI palette from here; only that origin
    const cors: Record<string, string> = req.headers.origin === "https://xpui.app.spotify.com"
      ? { "access-control-allow-origin": "https://xpui.app.spotify.com", vary: "origin" } : {};
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", ...cors });
    res.end(JSON.stringify({ ghostty, app: readJson(`${dir}/theme.json`) ?? {} }));
  } else if (p === "/pcm") {
    const tap = url.searchParams.get("tap") || "track";
    if (WIN) { // hudcap: everything that plays, or one app's process tree in / out
      const list = (k: string): string[] => (url.searchParams.get(k) ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
      const only = tap === "apps" ? list("only") : [], except = tap === "apps" ? list("except") : [];
      const want = only.length ? only : except;
      const app = want.length ? winApps.find((a) => want.includes(String(a.app).toLowerCase())) : null;
      if (want.length && !app) { res.writeHead(503).end(); return; } // not playing yet: the page retries
      const args = app ? ["capture", only.length ? "include" : "exclude", String(app.pid)] : ["capture"];
      let rec;
      try { rec = spawn(HUDCAP, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true }); } catch { res.writeHead(500).end(); return; }
      const desc = only.length ? `only ${only.join(", ")}` : except.length ? `all apps but ${except.join(", ")}` : winDevice;
      rec.on("error", () => { try { res.end(); } catch { /* */ } });
      req.socket.setNoDelay(true);
      res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "x-tap": want.length ? "apps" : tap,
        "x-sink": "wasapi", "x-sink-desc": encodeURIComponent(desc).replace(/%20/g, " ") });
      rec.stdout.pipe(res);
      const end = (): void => { rec.kill(); };
      res.on("close", end); req.on("close", end);
      rec.on("exit", () => res.end());
      return;
    }
    if (tap === "apps") {
      const list = (k: string): string[] => (url.searchParams.get(k) ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
      const only = list("only"), except = list("except"), node = `audio-hud-apps-${++appsTapN}`;
      const pickApp = (a: string, n: string): boolean => {
        const keys = [a.toLowerCase(), n.toLowerCase()];
        return only.length ? keys.some((x) => only.includes(x)) : !keys.some((x) => except.includes(x));
      };
      let rec;
      try {
        rec = spawn("pw-record", ["--raw", "--format", "f32", "--rate", "48000", "--channels", "2", "--latency", String(defaultQuantum),
          "-P", `{ node.autoconnect=false node.name=${node} node.description=audio-hud-apps }`, "-"], { stdio: ["ignore", "pipe", "ignore"] });
      } catch { res.writeHead(500).end(); return; }
      let open = true;
      const desc = only.length ? `only ${only.join(", ")}` : except.length ? `all apps but ${except.join(", ")}` : "all apps";
      rec.on("error", () => { try { res.end(); } catch { /* */ } });
      req.socket.setNoDelay(true);
      res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "x-tap": "apps", "x-sink": node,
        "x-sink-desc": encodeURIComponent(desc).replace(/%20/g, " ") });
      rec.stdout.pipe(res);
      const end = (): void => { open = false; rec.kill(); };
      res.on("close", end); req.on("close", end);
      rec.on("exit", () => { open = false; res.end(); });
      manageAppLinks(node, pickApp, () => open);
      return;
    }
    const sinks = await listSinks();
    const def = await getDefaultSink();
    const nameOf = (n: string): string => sinks.find((s) => s.name === n)?.description ?? n;
    let target: string | null; let nodeTap: string;
    if (tap === "heard") { target = null; nodeTap = "heard"; }
    else if (tap === "track") { target = sinks.some((s) => s.name === "easyeffects_sink") ? "easyeffects_sink" : def; nodeTap = "track"; }
    else { target = tap; nodeTap = "custom"; }
    const sinkName = target ?? def;
    const node = `audio-hud-${nodeTap}`;
    const args = ["--raw", "--format", "f32", "--rate", "48000", "--channels", "2", "--latency", String(defaultQuantum),
      "-P", `{ stream.capture.sink=true node.name=${node} node.description=${node} }`];
    if (target) args.push("--target", target);
    args.push("-");
    let rec;
    try { rec = spawn("pw-record", args, { stdio: ["ignore", "pipe", "ignore"] }); }
    catch { res.writeHead(500).end(); return; }
    rec.on("error", () => { try { res.end(); } catch { /* */ } });
    req.socket.setNoDelay(true);
    res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store",
      "x-tap": tap, "x-sink": sinkName, "x-sink-desc": encodeURIComponent(nameOf(sinkName)).replace(/%20/g, " ") });
    rec.stdout.pipe(res);
    res.on("close", () => rec.kill());
    req.on("close", () => rec.kill());
    rec.on("exit", () => res.end());
  } else if (p === "/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write(": hi\n\n");
    clients.add(res);
    res.on("close", () => clients.delete(res));
    if (lastNow) sse(res, "now", lastNow);
    if (lastChain) sse(res, "chain", lastChain);
    sse(res, "vis", visState());
    if (!WIN) void checkDesk(); // the window may have moved desktops since the last switch
  } else if (p === "/vis" && req.method === "POST") { // Simple Grid (KWin effect): ?grid=1|0&s=<screen>, one per monitor view
    const s = url.searchParams.get("s") ?? "";
    if (url.searchParams.get("grid") === "1") gridOn.add(s); else gridOn.delete(s);
    pushVis();
    if (!gridOn.size) scheduleDesk(); // leaving the grid usually means a desktop switch too
    sendJson(res, 200, { ok: true });
  } else if (p === "/log" && req.method === "POST") {
    const b = json(await readBody(req));
    const s = b?.summary;
    if (!db || !s || typeof s !== "object" || typeof s.trackid !== "string") { sendJson(res, 400, { ok: false }); return; }
    try {
      db.prepare("INSERT INTO tracks(trackid,title,artist,played_at,summary,lane) VALUES(?,?,?,?,?,?)").run(
        s.trackid, String(s.title ?? ""), String(s.artist ?? ""), Number.isFinite(Number(s.played_at)) ? Number(s.played_at) : Date.now(),
        JSON.stringify(s), b.lane == null ? null : JSON.stringify(b.lane));
      sendJson(res, 200, { ok: true });
    } catch { sendJson(res, 500, { ok: false }); }
  } else if (p === "/track") {
    const id = url.searchParams.get("id") ?? "";
    let out: Obj = { plays: 0, last: null, lane: null };
    try {
      if (db) {
        const n = db.prepare("SELECT COUNT(*) AS n FROM tracks WHERE trackid=?").get(id) as Obj;
        const r = db.prepare("SELECT summary, lane FROM tracks WHERE trackid=? ORDER BY played_at DESC, id DESC LIMIT 1").get(id) as Obj | undefined;
        out = { plays: Number(n?.n ?? 0), last: r ? json(r.summary) : null, lane: r?.lane ? json(r.lane) : null };
      }
    } catch { /* keep empty */ }
    sendJson(res, 200, out);
  } else if (p === "/win") { // Windows: the page's own title bar drives the Edge window through hudcap
    if (!WIN) { res.writeHead(404).end(); return; }
    const cmd = url.searchParams.get("cmd") ?? "";
    if (req.method === "POST" && ["min", "max", "close", "drag", "clip"].includes(cmd)) {
      if (cmd !== "clip") spawn(HUDCAP, ["win", cmd], { stdio: "ignore", windowsHide: true });
      else if (!clipProc || clipProc.exitCode !== null) clipProc = spawn(HUDCAP, ["win", "clip"], { stdio: "ignore", windowsHide: true });
    }
    sendJson(res, 200, { ok: true });
  } else if (p === "/layout") {
    if (req.method === "PUT") {
      const b = json(await readBody(req));
      if (!b || !Array.isArray(b.layouts)) { sendJson(res, 400, { ok: false }); return; }
      try { mkdirSync(CONF_DIR, { recursive: true }); writeFileSync(`${CONF_DIR}/layout.json`, JSON.stringify(b, null, 1)); sendJson(res, 200, { ok: true }); }
      catch { sendJson(res, 500, { ok: false }); }
    } else sendJson(res, 200, readJson(`${CONF_DIR}/layout.json`) ?? {});
  } else if (p === "/library") {
    const fields: Record<string, number[]> = Object.fromEntries(LIB_FIELDS.map((f) => [f, []]));
    let n = 0;
    try {
      const rows = db ? db.prepare("SELECT summary FROM tracks WHERE id IN (SELECT MAX(id) FROM tracks GROUP BY trackid)").all() as Obj[] : [];
      for (const r of rows) {
        const s = json(r.summary);
        if (!s) continue;
        n++;
        for (const f of LIB_FIELDS) { const v = s[f]; if (typeof v === "number" && Number.isFinite(v)) fields[f].push(v); }
      }
      for (const f of LIB_FIELDS) fields[f].sort((a, b) => a - b);
    } catch { /* partial */ }
    sendJson(res, 200, { n, fields });
  } else {
    res.writeHead(404).end();
  }
}

const server = createServer((req, res) => {
  handle(req, res).catch(() => { try { if (!res.headersSent) res.writeHead(500); res.end(); } catch { /* */ } });
});
server.on("clientError", (_e, sock) => { try { sock.destroy(); } catch { /* */ } });
process.on("uncaughtException", (e) => console.error("audio-hud:", e));
process.on("unhandledRejection", (e) => console.error("audio-hud:", e));
server.listen(PORT, "127.0.0.1", () => console.log(`audio-hud: http://127.0.0.1:${PORT} (quantum ${defaultQuantum})`));
