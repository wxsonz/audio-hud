// Score the engine against a public set of annotated drum recordings, each
// read twice: the drums alone and the same take with its band. Tempo, beat,
// meter, the bar's beat 1, and whether a chord or a key is shown.
//   node tools/truth_drums.ts <set folder>
// The folder holds pcm/<name>_Drum.f32 and pcm/<name>_MIX.f32 (stereo, 48 kHz)
// and the beat annotations under repo/MDB Drums/annotations/beats. One
// process per track, JOBS at a time. Not part of `npm test` (PROOF-9).
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import
{
	engine_create, engine_push, engine_snapshot, engine_tempo_view,
} from "../dsp/engine/index.ts";
import { RATE } from "../shared/index.ts";

const JOBS = 16;
/* a view every this many frames (0.5 s), from WARM_S on */
const VIEW = RATE / 2;
const WARM_S = 8;
/* tempo is right within this share of the true tempo */
const TEMPO_TOL = 0.04;
/* a beat is right within this many ms; off-beat within this share of a beat
 * from half a beat away; beat 1 within this share of a beat */
const BEAT_TOL_MS = 50;
const OFF_TOL = 0.12;
const BAR_TOL = 0.25;
/* a chord is shown over this score */
const CHORD_SHOWN = 0.6;
const KINDS = ["Drum", "MIX"];
const BEATS_DIR = join("repo", "MDB Drums", "annotations", "beats");
/* tempo ratios (engine / truth) that have a name; the rest are other */
const RATIOS: [string, number][] = [["right", 1], ["half", 0.5], ["double", 2]];

type t_beat = { t_s: number; in_bar: number };

export type t_drums_score =
{
	views: number;
	/* views per tempo class: right, half, double, other */
	tempo: Record<string, number>;
	/* among views with the right tempo and a beat */
	beat_ok: number;
	beat_off: number;
	beat_n: number;
	beat_err_ms: number[];
	meter4: number;
	/* among views with the right tempo and the necklace shown */
	bar_ok: number;
	bar_n: number;
	chord: number;
	key: number;
};

/* the annotated beats: `time position` per line */
function drums_beats(path: string): t_beat[]
{
	return readFileSync(path, "utf8").split("\n").map((l) => l.trim())
		.filter((l) => l !== "").map((l) => l.split(/\s+/))
		.map((p) => ({ t_s: Number(p[0]), in_bar: Number(p[1]) }));
}

/* the last index whose t_s is at or before t */
function drums_index(list: t_beat[], t: number): number
{
	let lo = 0, hi = list.length - 1;

	while (lo < hi)
	{
		const mid = (lo + hi + 1) >> 1;

		if (list[mid].t_s <= t)
			lo = mid;
		else
			hi = mid - 1;
	}
	return lo;
}

/* x wrapped into -period/2 .. period/2 */
function drums_wrap(x: number, period: number): number
{
	const y = ((x % period) + period) % period;

	return y > period / 2 ? y - period : y;
}

/* the beat's length at beat i: the median of the 4 intervals around it */
function drums_beat_s(beats: t_beat[], i: number): number
{
	const iv: number[] = [];
	const stop = Math.min(beats.length - 1, i + 2);

	for (let j = Math.max(0, i - 2); j < stop; j++)
		iv.push(beats[j + 1].t_s - beats[j].t_s);
	iv.sort((a, b) => a - b);
	return iv[iv.length >> 1];
}

function drums_tempo_class(bpm: number, truth: number): string
{
	for (const [name, r] of RATIOS)
	{
		if (Math.abs(bpm / truth - r) <= TEMPO_TOL * r)
			return name;
	}
	return "other";
}

/* one recording through the engine, a view every 0.5 s */
function drums_kind(path: string, beats: t_beat[]): t_drums_score
{
	const raw = readFileSync(path);
	const pcm = new Float32Array(raw.buffer, raw.byteOffset,
		raw.byteLength >> 2);
	const e = engine_create({});
	const s: t_drums_score = {
		views: 0, tempo: {}, beat_ok: 0, beat_off: 0, beat_n: 0,
		beat_err_ms: [], meter4: 0, bar_ok: 0, bar_n: 0, chord: 0, key: 0,
	};
	const end = Math.min(pcm.length / 2,
		Math.floor(beats[beats.length - 1].t_s * RATE));

	for (let at = 0; at + VIEW <= end; at += VIEW)
	{
		/* 1. half a second of audio; the truth's tempo here */
		engine_push(e, pcm.subarray(2 * at, 2 * (at + VIEW)));
		const t = (at + VIEW) / RATE, bi = drums_index(beats, t);

		if (bi + 1 >= beats.length || bi < 4 || t < WARM_S)
			continue;
		const beat_s = drums_beat_s(beats, bi);
		const tv = engine_tempo_view(e), st = engine_snapshot(e);
		const cls = drums_tempo_class(tv.locked, 60 / beat_s);

		/* 2. tempo, meter, chord and key in every view */
		s.views++;
		s.tempo[cls] = (s.tempo[cls] ?? 0) + 1;
		s.meter4 += st.meter === 4 ? 1 : 0;
		s.chord += st.chord && st.chordScore > CHORD_SHOWN ? 1 : 0;
		s.key += st.key ? 1 : 0;
		if (cls !== "right" || !Number.isFinite(tv.sinceBeat))
			continue;
		/* 3. the beat: the engine's against the nearer annotated one */
		const last = beats[bi].t_s, next = beats[bi + 1].t_s;
		const err = drums_wrap(t - tv.sinceBeat - last, next - last);
		const phase = err / (next - last);

		s.beat_n++;
		s.beat_err_ms.push(1000 * err);
		s.beat_ok += Math.abs(1000 * err) <= BEAT_TOL_MS ? 1 : 0;
		s.beat_off += Math.abs(Math.abs(phase) - 0.5) <= OFF_TOL ? 1 : 0;
		if (!st.neck || st.neck.steps !== 16)
			continue;
		/* 4. beat 1: the necklace's bar against the annotated beat 1 */
		let k = bi;

		while (k > 0 && beats[k].in_bar !== 1)
			k--;
		s.bar_n++;
		if (Math.abs(drums_wrap(st.neck.sinceBar - (t - beats[k].t_s),
			4 * beat_s)) <= BAR_TOL * beat_s)
			s.bar_ok++;
	}
	return s;
}

/* one track, both kinds */
function drums_track(root: string, name: string): t_drums_score[]
{
	const beats = drums_beats(join(root, BEATS_DIR, `${name}_MIX.beats`));

	return KINDS.map((k) =>
		drums_kind(join(root, "pcm", `${name}_${k}.f32`), beats));
}

const pct = (a: number, b: number): string =>
	(b ? `${((100 * a) / b).toFixed(1)}%` : "-");

function drums_median(a: number[]): number
{
	const s = [...a].sort((x, y) => x - y);

	return s.length ? s[s.length >> 1] : NaN;
}

/* the block of one kind: every view counts once */
function drums_block(kind: string, all: t_drums_score[]): string
{
	/* 1. sums over the tracks */
	const sum = (f: (s: t_drums_score) => number): number =>
		all.reduce((a, s) => a + f(s), 0);
	const views = sum((s) => s.views);
	const cls = (c: string): number => sum((s) => s.tempo[c] ?? 0);
	const beat_n = sum((s) => s.beat_n);
	const other = views - cls("right") - cls("half") - cls("double");
	const errs = all.flatMap((s) => s.beat_err_ms);

	/* 2. the lines */
	return [
		`${kind}: ${views} views (every 0.5 s from ${WARM_S} s)`,
		`  tempo: right ${pct(cls("right"), views)}, half `
			+ `${pct(cls("half"), views)}, double ${pct(cls("double"), views)}`
			+ `, other ${pct(other, views)}`,
		`  beat (tempo right): within ${BEAT_TOL_MS} ms `
			+ `${pct(sum((s) => s.beat_ok), beat_n)}, off-beat `
			+ `${pct(sum((s) => s.beat_off), beat_n)}, median error `
			+ `${drums_median(errs).toFixed(1)} ms`,
		`  meter 4: ${pct(sum((s) => s.meter4), views)}`,
		`  beat 1 (tempo right, necklace shown): `
			+ `${pct(sum((s) => s.bar_ok), sum((s) => s.bar_n))} of `
			+ `${sum((s) => s.bar_n)} views`,
		`  chord shown: ${pct(sum((s) => s.chord), views)}; key named: `
			+ `${pct(sum((s) => s.key), views)}`,
	].join("\n");
}

/* run this file again for one track, and read the scores it prints */
function drums_spawn(root: string, name: string): Promise<t_drums_score[]>
{
	return new Promise((resolve, reject) =>
	{
		execFile(process.execPath, [
			"--no-warnings", import.meta.filename, "--track", root, name,
		], { maxBuffer: 1 << 26 }, (err, out) =>
		{
			if (err)
				reject(err);
			else
				resolve(JSON.parse(out) as t_drums_score[]);
		});
	});
}

async function drums_main(argv: string[]): Promise<void>
{
	/* 1. one track: print its scores as JSON */
	if (argv[0] === "--track")
	{
		process.stdout.write(JSON.stringify(drums_track(argv[1], argv[2])));
		return;
	}
	/* 2. the set: every track with drums alone, JOBS at a time */
	const root = argv[0];

	if (!root || !existsSync(join(root, "pcm")))
	{
		console.error("usage: node tools/truth_drums.ts <set folder>");
		process.exit(2);
	}
	const names = readdirSync(join(root, "pcm"))
		.filter((f) => f.endsWith("_Drum.f32"))
		.map((f) => f.slice(0, -"_Drum.f32".length)).sort();
	const all: t_drums_score[][] = new Array(names.length);
	let next = 0;
	const worker = async (): Promise<void> =>
	{
		while (next < names.length)
		{
			const i = next++;

			all[i] = await drums_spawn(root, names[i]);
		}
	};

	await Promise.all(Array.from({ length: JOBS }, worker));
	/* 3. the count, and a block per kind */
	console.log(`${names.length} tracks read`);
	KINDS.forEach((k, i) =>
		console.log(drums_block(k === "Drum" ? "drums alone" : "with the band",
			all.map((a) => a[i]))));
}

await drums_main(process.argv.slice(2));
