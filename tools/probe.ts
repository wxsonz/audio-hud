// Offline probe: run a recording through the engine and print, once a second,
// what the rhythm necklace and the chord/progression stages see.
//   pw-record --raw --format f32 --rate 48000 --channels 2 /tmp/x.f32
//   (add -P stream.capture.sink=true, play a song, then ^C)
//   node tools/probe.ts /tmp/x.f32
import { readFileSync } from "node:fs";
import
{
	engine_create, engine_push, engine_snapshot,
} from "../dsp/engine/index.ts";
import type { t_stats } from "../shared/index.ts";

const RATE = 48000;
const CHUNK = 8192;

function probe_num(x: number): string
{
	return Number.isFinite(x) ? x.toFixed(1) : "-";
}

/* one necklace layer: its active steps and, if it has one, its name */
function probe_layer(s: t_stats, b: number): string
{
	const nk = s.neck;

	if (!nk)
		return "";
	const name = nk.names[b] ? `=${nk.names[b]}` : "";

	return `[${nk.active[b].join(",")}]${name}`;
}

/* the groove the necklace found, or why there is none */
function probe_groove(s: t_stats): string
{
	if (!s.neck)
		return "no tempo lock";
	return s.neck.groove || "none";
}

/* the progression name, "~" in front when it is approximate */
function probe_prog(s: t_stats): string
{
	if (!s.prog)
		return "none";
	return (s.prog.approx ? "~" : "") + s.prog.name;
}

function probe_line(s: t_stats, sec: number): string
{
	/* 1. the parts that need a choice */
	const groove = probe_groove(s);
	const chord = s.chordScore > 0.6 ? s.chord : ".";
	const hist = s.timeline.map((c) => c.roman || c.name).join(" ");
	const prog = probe_prog(s);
	const key = `${s.key || "?"}(${s.keyScore.toFixed(2)})`;

	/* 2. one line */
	return [
		`${String(sec).padStart(3)}s`,
		`bpm ${probe_num(s.bpm)} raw ${probe_num(s.bpmRaw)} m${s.meter}`,
		`lo${probe_layer(s, 0)} mid${probe_layer(s, 1)} hi${probe_layer(s, 2)}`,
		`-> ${groove}`,
		`| ${key} ${chord}(${s.chordScore.toFixed(2)})`,
		`hist ${hist || s.chords.join(" ")}`,
		`-> ${prog}`,
	].join("  ");
}

function probe_main(path: string | undefined): void
{
	if (!path)
	{
		console.error("usage: node tools/probe.ts <recording.f32>");
		process.exit(1);
	}
	/* 1. the recording as float samples, and an engine */
	const buf = readFileSync(path);
	const n = buf.byteLength >> 2;
	const sig = new Float32Array(buf.buffer, buf.byteOffset, n);
	const engine = engine_create({ spectral: true });
	const per_sec = RATE * 2;
	const seen = new Set<string>();

	/* 2. feed one second at a time, print what the stages see */
	for (let i = 0, t = 0; i + per_sec <= sig.length; i += per_sec, t++)
	{
		for (let j = 0; j < per_sec; j += CHUNK)
		{
			const end = Math.min(i + per_sec, i + j + CHUNK);

			engine_push(engine, sig.subarray(i + j, end));
		}
		const s = engine_snapshot(engine);

		console.log(probe_line(s, t + 1));
		s.chords.forEach((c) => seen.add(c));
	}
	console.log(`\nchords committed: ${[...seen].join(" ")}`);
}

probe_main(process.argv[2]);
