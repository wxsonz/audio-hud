// Score the engine's rhythm readings against the truth set that
// tools/truth_build.ts made: tempo, beat phase, meter and the bar's beat 1,
// as the share of twice-a-second views that are right.
//   node tools/truth_score.ts <set folder> [--json out.json] [--only id,id]
// One process per song, JOBS at a time. Not part of `npm test` (PROOF-9: it
// reads real music from outside the repo).
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync }
	from "node:fs";
import { join } from "node:path";
import
{
	engine_create, engine_push, engine_snapshot, engine_tempo_view,
} from "../dsp/engine/index.ts";

const RATE = 48000;
const JOBS = 16;
/* a view every this many frames (0.5 s), from WARM_S on */
const VIEW = RATE / 2;
const WARM_S = 10;
/* tempo is right within this share of the true tempo */
const TEMPO_TOL = 0.02;
/* a beat is right within this many ms of the true beat (after the engine's
 * fixed delay, LATENCY_MS, is taken off); beat 1 within a quarter beat */
const BEAT_TOL_MS = 40;
const LATENCY_MS = 0;
/* tempo ratios (engine / truth) that have a name */
const RATIOS: [string, number][] = [
	["right", 1], ["double", 2], ["half", 0.5], ["3:2", 1.5], ["2:3", 2 / 3],
	["4:3", 4 / 3], ["3:4", 0.75], ["triple", 3], ["third", 1 / 3],
];

type t_labels =
{
	id: string;
	title: string;
	duration_s: number;
	tempos: { t_s: number; bpm: number }[];
	bars: { t_s: number; beats: number; bpm: number }[];
	beats: { t_s: number; in_bar: number }[];
};

export type t_song_score =
{
	id: string;
	views: number;
	/* views per tempo class: right, double, half, ..., other, none */
	tempo: Record<string, number>;
	/* views with the right tempo whose whole BPM is the chart's, rounded,
	 * and the period's error in percent in each of those views */
	bpm_exact: number;
	period_err: number[];
	/* right-tempo views in or just after a bar that is not a whole number of
	 * beats (3.5, 4.75): the chart's beat moves by a part of a beat there,
	 * so no beat or beat 1 is counted */
	uneven: number;
	/* among views with the right tempo, in even bars */
	beat_ok: number;
	beat_off: number;
	beat_n: number;
	/* signed beat errors in ms of those views, for the delay */
	beat_err_ms: number[];
	/* among views whose true bar has 3 or 4 beats */
	meter_ok: number;
	meter_n: number;
	meter3_ok: number;
	meter3_n: number;
	/* the same, in runs of 3-beat bars that are RUN_S old or older */
	meter3_run_ok: number;
	meter3_run_n: number;
	meter3_false: number;
	/* among views with the right tempo in a 4-beat bar, necklace shown */
	bar_ok: number;
	bar_n: number;
	first_right_s: number;
	bpm_true: string;
};

/* the last index whose t_s is at or before t */
function score_index(list: { t_s: number }[], t: number): number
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
function score_wrap(x: number, period: number): number
{
	const y = ((x % period) + period) % period;

	return y > period / 2 ? y - period : y;
}

/* A run of bars of one length has to be this old (s) before its meter can
 * be known: 4 s are 3 bars of 3 at 135 BPM. A single 3-beat bar among 4-beat
 * ones, or the first seconds of a run, cannot be called by anything. */
const RUN_S = 4;

/* seconds the bars have had the length of bar `i`, up to the time `t` */
function score_run_age(
	bars: { t_s: number; beats: number }[], i: number, t: number): number
{
	let j = i;

	while (j > 0 && bars[j - 1].beats === bars[i].beats)
		j--;
	return t - bars[j].t_s;
}

/* a bar whose length is not a whole number of beats (none: even) */
function score_uneven(bar: { beats: number } | undefined): boolean
{
	return !!bar && Math.abs(bar.beats - Math.round(bar.beats)) > 1e-6;
}

function score_tempo_class(bpm: number, truth: number): string
{
	if (!Number.isFinite(bpm))
		return "none";
	for (const [name, r] of RATIOS)
	{
		if (Math.abs(bpm / truth - r) <= TEMPO_TOL * r)
			return name;
	}
	return "other";
}

/* one song through the engine, a view every 0.5 s */
function score_song(dir: string): t_song_score
{
	const lab = JSON.parse(readFileSync(join(dir, "labels.json"), "utf8")) as
		t_labels;
	const raw = readFileSync(join(dir, "mix.f32"));
	const pcm = new Float32Array(raw.buffer, raw.byteOffset,
		raw.byteLength >> 2);
	const e = engine_create({});
	const s: t_song_score = {
		id: lab.id, views: 0, tempo: {}, bpm_exact: 0, period_err: [],
		uneven: 0, beat_ok: 0, beat_off: 0, beat_n: 0,
		beat_err_ms: [], meter_ok: 0, meter_n: 0, meter3_ok: 0, meter3_n: 0,
		meter3_run_ok: 0, meter3_run_n: 0,
		meter3_false: 0, bar_ok: 0, bar_n: 0,
		first_right_s: NaN,
		bpm_true: [...new Set(lab.tempos.map((t) => t.bpm))].slice(0, 4)
			.join("/"),
	};
	const end = Math.min(pcm.length / 2,
		Math.floor(lab.beats[lab.beats.length - 1].t_s * RATE));

	for (let at = 0; at + VIEW <= end; at += VIEW)
	{
		/* 1. half a second of audio */
		engine_push(e, pcm.subarray(2 * at, 2 * (at + VIEW)));
		const t = (at + VIEW) / RATE;
		const bi = score_index(lab.beats, t);

		if (bi + 1 >= lab.beats.length)
			break;
		/* 2. the truth here: tempo from the beat we are in, its bar */
		const beat_s = lab.beats[bi + 1].t_s - lab.beats[bi].t_s;
		const bar_i = score_index(lab.bars, t), bar = lab.bars[bar_i];
		const tv = engine_tempo_view(e), st = engine_snapshot(e);
		const cls = score_tempo_class(tv.locked, 60 / beat_s);

		if (cls === "right" && !Number.isFinite(s.first_right_s))
			s.first_right_s = t;
		if (t < WARM_S)
			continue;
		s.views++;
		s.tempo[cls] = (s.tempo[cls] ?? 0) + 1;
		if (cls !== "right" || !Number.isFinite(tv.sinceBeat))
			continue;
		/* 3. meter, where the true bar has 3 or 4 beats (at another tempo
		 * the engine's beats are not the chart's, and neither is its bar) */
		if (bar.beats === 3 || bar.beats === 4)
		{
			s.meter_n++;
			if (st.meter === bar.beats)
				s.meter_ok++;
			if (bar.beats === 3)
			{
				const old = score_run_age(lab.bars, bar_i, t) >= RUN_S;

				s.meter3_n++;
				s.meter3_ok += st.meter === 3 ? 1 : 0;
				s.meter3_run_n += old ? 1 : 0;
				s.meter3_run_ok += old && st.meter === 3 ? 1 : 0;
			}
			else if (st.meter === 3)
				s.meter3_false++;
		}
		/* 4. the tempo to the BPM, and the period */
		if (tv.locked === Math.round(60 / beat_s))
			s.bpm_exact++;
		s.period_err.push(100 * (tv.period / beat_s - 1));
		if (score_uneven(bar) || score_uneven(lab.bars[bar_i - 1]))
		{
			s.uneven++;
			continue;
		}
		/* 5. the beat: the engine's time since its beat against the truth's */
		const err = score_wrap(tv.sinceBeat - (t - lab.beats[bi].t_s),
			beat_s) * 1000 - LATENCY_MS;

		s.beat_n++;
		s.beat_err_ms.push(err);
		if (Math.abs(err) <= BEAT_TOL_MS)
			s.beat_ok++;
		else if (Math.abs(Math.abs(err) - beat_s * 500) <= BEAT_TOL_MS)
			s.beat_off++;
		/* 6. beat 1: the necklace's time since its bar against the truth's */
		if (bar.beats === 4 && st.neck && st.neck.steps === 16)
		{
			const bar_s = 4 * beat_s;
			const berr = score_wrap(st.neck.sinceBar - (t - bar.t_s), bar_s)
				- LATENCY_MS / 1000;

			s.bar_n++;
			if (Math.abs(berr) <= beat_s / 4)
				s.bar_ok++;
		}
	}
	return s;
}

const pct = (a: number, b: number): string =>
	(b ? `${Math.round((100 * a) / b)}%` : "-").padStart(4);

function score_median(a: number[]): number
{
	const s = [...a].sort((x, y) => x - y);

	return s.length ? s[s.length >> 1] : NaN;
}

function score_quantile(a: number[], q: number): number
{
	const s = [...a].sort((x, y) => x - y);

	return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]
		: NaN;
}

function score_line(s: t_song_score): string
{
	const wrong = Object.entries(s.tempo).filter(([k]) => k !== "right")
		.sort((a, b) => b[1] - a[1]).map(([k, v]) =>
			`${k} ${Math.round((100 * v) / s.views)}%`).join(", ");

	return `${s.id.padEnd(34)} ${s.bpm_true.padEnd(16)} `
		+ `tempo ${pct(s.tempo.right ?? 0, s.views)}  `
		+ `beat ${pct(s.beat_ok, s.beat_n)} (off ${pct(s.beat_off, s.beat_n)}`
		+ `, ${score_median(s.beat_err_ms).toFixed(0).padStart(4)} ms)  `
		+ `meter ${pct(s.meter_ok, s.meter_n)}  `
		+ `beat1 ${pct(s.bar_ok, s.bar_n)}  ${wrong}`;
}

/* the totals: every view counts once */
function score_totals(all: t_song_score[]): string
{
	/* 1. sums over the songs, and the tempo classes */
	const sum = (f: (s: t_song_score) => number): number =>
		all.reduce((a, s) => a + f(s), 0);
	const views = sum((s) => s.views);
	const errs = all.flatMap((s) => s.beat_err_ms);
	const right = sum((s) => s.tempo.right ?? 0);
	const perr = all.flatMap((s) => s.period_err.map(Math.abs));
	const cls = new Map<string, number>();

	for (const s of all)
	{
		for (const [k, v] of Object.entries(s.tempo))
			cls.set(k, (cls.get(k) ?? 0) + v);
	}
	const classes = [...cls].sort((a, b) => b[1] - a[1]).map(([k, v]) =>
		`${k} ${((100 * v) / views).toFixed(1)}%`).join(", ");
	/* 2. the lines */
	const songs_right = all.filter((s) =>
		(s.tempo.right ?? 0) > 0.8 * s.views).length;

	return [
		`${all.length} songs, ${views} views (every 0.5 s from ${WARM_S} s)`,
		`tempo: ${classes}`,
		`songs with the tempo right in over 80% of views: ${songs_right}`
			+ ` of ${all.length}`,
		`tempo to the BPM (tempo right): `
			+ `${pct(sum((s) => s.bpm_exact), right)}; period error, median `
			+ `${score_median(perr).toFixed(2)}%, 90th percentile `
			+ `${score_quantile(perr, 0.9).toFixed(2)}%`,
		`views in or after an uneven bar, not counted below: `
			+ `${sum((s) => s.uneven)}`,
		`beat (tempo right): within ${BEAT_TOL_MS} ms `
			+ `${pct(sum((s) => s.beat_ok), sum((s) => s.beat_n))}, on the `
			+ `off-beat ${pct(sum((s) => s.beat_off), sum((s) => s.beat_n))}`
			+ `, median error ${score_median(errs).toFixed(1)} ms`,
		`tempo and beat both right: `
			+ `${pct(sum((s) => s.beat_ok), views)} of all views`,
		`meter (tempo right, true bar of 3 or 4): `
			+ `${pct(sum((s) => s.meter_ok), sum((s) => s.meter_n))}; bars `
			+ `of 3 found `
			+ `${pct(sum((s) => s.meter3_ok), sum((s) => s.meter3_n))} of `
			+ `${sum((s) => s.meter3_n)} views, once the run is ${RUN_S} s `
			+ `old ${pct(sum((s) => s.meter3_run_ok),
				sum((s) => s.meter3_run_n))} of `
			+ `${sum((s) => s.meter3_run_n)}; bars of 4 called 3 in `
			+ `${sum((s) => s.meter3_false)} views`,
		`a meter of 3 shown is a bar of 3 in `
			+ `${pct(sum((s) => s.meter3_ok),
				sum((s) => s.meter3_ok + s.meter3_false))} of its views`,
		`beat 1 (tempo right, 4-beat bar, necklace shown): `
			+ `${pct(sum((s) => s.bar_ok), sum((s) => s.bar_n))}; of all `
			+ `views ${pct(sum((s) => s.bar_ok), views)}`,
	].join("\n");
}

/* run this file again for one song, and read the score it prints */
function score_spawn(dir: string): Promise<t_song_score>
{
	return new Promise((resolve, reject) =>
	{
		execFile(process.execPath, [
			"--no-warnings", import.meta.filename, "--song", dir,
		], { maxBuffer: 1 << 26 }, (err, out) =>
		{
			if (err)
				reject(err);
			else
				resolve(JSON.parse(out) as t_song_score);
		});
	});
}

async function score_main(argv: string[]): Promise<void>
{
	/* 1. one song: print its score as JSON */
	if (argv[0] === "--song")
	{
		process.stdout.write(JSON.stringify(score_song(argv[1])));
		return;
	}
	/* 2. the set: every song folder with labels, JOBS at a time */
	const root = argv[0];
	const only = argv.includes("--only")
		? argv[argv.indexOf("--only") + 1].split(",") : null;
	const dirs = readdirSync(root).filter((d) =>
		existsSync(join(root, d, "labels.json"))
		&& (!only || only.includes(d))).sort();
	const all: t_song_score[] = new Array(dirs.length);
	let next = 0;
	const worker = async (): Promise<void> =>
	{
		while (next < dirs.length)
		{
			const i = next++;

			all[i] = await score_spawn(join(root, dirs[i]));
		}
	};

	await Promise.all(Array.from({ length: JOBS }, worker));
	/* 3. a line per song, the totals, and the scores as JSON when asked */
	for (const s of all)
		console.log(score_line(s));
	console.log(score_totals(all));
	if (argv.includes("--json"))
		writeFileSync(argv[argv.indexOf("--json") + 1],
			JSON.stringify(all));
}

await score_main(process.argv.slice(2));
