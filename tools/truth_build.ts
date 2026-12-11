// Build the rhythm truth set from a folder of DTX charts (a rhythm game's
// guitar and bass charts): per song the full mix as raw PCM (f32, 48 kHz,
// stereo: the backing track plus every chip's own sound at its time) and the
// chart's bars, beats and tempos as labels.json. The audio and the labels are
// other people's work: they stay out of git (SHAPE-7).
//   node tools/truth_build.ts <charts folder> <out folder>
// Needs ffmpeg on PATH. Scored by tools/truth_score.ts.
import { execFile } from "node:child_process";
import
{
	existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { dtx_parse } from "./truth_dtx.ts";
import type { t_dtx, t_dtx_chip } from "./truth_dtx.ts";

const RATE = 48000;
/* ffmpeg processes at once */
const JOBS = 16;
/* a chip that a later chip of its part cuts off fades out over this long */
const FADE_S = 0.004;
/* the hardest guitar chart of a song, under its three names */
const CHARTS = ["g_mst.dtx", "mst_g.dtx", "mst.dtx"];

type t_pcm = Float32Array;

/* every folder under `root` that holds a chart, with the chart's name */
function build_find_songs(root: string): { dir: string; chart: string }[]
{
	/* 1. walk the tree: a folder with a chart is a song */
	const out: { dir: string; chart: string }[] = [];
	const walk = (dir: string): void =>
	{
		const names = readdirSync(dir);
		const chart = CHARTS.find((c) => names.includes(c));

		if (chart)
			out.push({ dir, chart });
		for (const n of names)
		{
			if (statSync(join(dir, n)).isDirectory())
				walk(join(dir, n));
		}
	};

	walk(root);
	return out.sort((a, b) => a.dir.localeCompare(b.dir));
}

/* chart text: UTF-16 when it starts with that mark, else Shift_JIS */
function build_read_chart(path: string): string
{
	const bytes = readFileSync(path);

	if (bytes[0] === 0xff && bytes[1] === 0xfe)
		return new TextDecoder("utf-16le").decode(bytes.subarray(2));
	return new TextDecoder("shift_jis").decode(bytes);
}

/* one audio file as interleaved stereo f32 at 48 kHz */
function build_decode(path: string): Promise<t_pcm>
{
	/* 1. ffmpeg writes raw f32 to its output; whole frames are kept */
	return new Promise((resolve, reject) =>
	{
		execFile("ffmpeg", [
			"-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar",
			`${RATE}`, "-",
		], { encoding: "buffer", maxBuffer: 1 << 30 }, (err, out) =>
		{
			if (err)
				reject(new Error(`${path}: ${err.message}`));
			else
				resolve(new Float32Array(out.buffer.slice(
					out.byteOffset, out.byteOffset + out.byteLength
					- (out.byteLength % 8))));
		});
	});
}

/* decode every file the chips use, JOBS at a time */
async function build_decode_all(
	dir: string, files: string[]): Promise<Map<string, t_pcm>>
{
	/* 1. JOBS workers take the next file until none is left */
	const out = new Map<string, t_pcm>();
	let next = 0;
	const worker = async (): Promise<void> =>
	{
		while (next < files.length)
		{
			const f = files[next++];

			if (existsSync(join(dir, f)))
				out.set(f, await build_decode(join(dir, f)));
		}
	};

	await Promise.all(Array.from({ length: JOBS }, worker));
	return out;
}

/* add `src` into `mix` from frame `at`, for at most `frames` frames, the last
 * FADE_S of a cut sound fading out */
function build_add(
	mix: t_pcm, src: t_pcm, at: number,
	shape: { frames: number; gain_l: number; gain_r: number }): void
{
	const n = Math.min(shape.frames, src.length / 2, mix.length / 2 - at);
	const fade = Math.round(FADE_S * RATE);
	const is_cut = shape.frames < src.length / 2;

	for (let i = 0; i < n; i++)
	{
		const g = is_cut && i > n - fade ? (n - i) / fade : 1;

		mix[2 * (at + i)] += src[2 * i] * shape.gain_l * g;
		mix[2 * (at + i) + 1] += src[2 * i + 1] * shape.gain_r * g;
	}
}

/* The song as the game plays it: the backing track and every chip. A guitar
 * or bass chip stops when the next chip of its part starts (DTXMania mutes
 * the previous note), autoplay sounds ring out. `only` keeps one part. */
function build_render(
	chart: t_dtx, pcm: Map<string, t_pcm>,
	only?: t_dtx_chip["part"]): t_pcm
{
	/* 1. the length: the last sound's end */
	const chips = chart.chips.filter((c) =>
		pcm.has(chart.wavs.get(c.wav)!.file) && (!only || c.part === only));
	let frames = 0;

	for (const c of chips)
	{
		const src = pcm.get(chart.wavs.get(c.wav)!.file)!;

		frames = Math.max(frames, Math.round(c.t_s * RATE) + src.length / 2);
	}
	const mix = new Float32Array(frames * 2);

	/* 2. each chip at its time, with its volume and pan */
	chips.forEach((c, i) =>
	{
		const w = chart.wavs.get(c.wav)!, src = pcm.get(w.file)!;
		const at = Math.round(c.t_s * RATE), g = w.volume / 100;
		const later = c.part === "guitar" || c.part === "bass"
			? chips.slice(i + 1).find((x) => x.part === c.part
				&& x.t_s > c.t_s)
			: undefined;
		const until = later ? Math.round(later.t_s * RATE) - at : Infinity;

		build_add(mix, src, at, {
			frames: until,
			gain_l: g * Math.min(1, 1 - w.pan / 100),
			gain_r: g * Math.min(1, 1 + w.pan / 100),
		});
	});
	return mix;
}

/* one song: decode, render, write mix.f32, bass.f32 (when the chart has a
 * bass part) and labels.json; returns the line to print */
async function build_song(
	dir: string, chart_name: string, out_root: string): Promise<string>
{
	/* 1. the chart and the files it plays */
	const id = basename(dir).replace(/_GB$/, "");
	const chart = dtx_parse(build_read_chart(join(dir, chart_name)));
	const files = [...new Set(chart.chips.map((c) =>
		chart.wavs.get(c.wav)!.file))];
	const pcm = await build_decode_all(dir, files);
	const missing = files.filter((f) => !pcm.has(f)).length;

	/* 2. the mix, and the bass alone */
	const mix = build_render(chart, pcm);
	const has_bass = chart.chips.some((c) => c.part === "bass");
	const out = join(out_root, id);
	const dur = mix.length / 2 / RATE;

	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, "mix.f32"), Buffer.from(mix.buffer));
	if (has_bass)
		writeFileSync(join(out, "bass.f32"),
			Buffer.from(build_render(chart, pcm, "bass").buffer));
	/* 3. the labels */
	writeFileSync(join(out, "labels.json"), JSON.stringify({
		id, title: chart.title, artist: chart.artist, chart: chart_name,
		source: dirname(dir), duration_s: dur, has_bass,
		tempos: chart.tempos,
		bars: chart.bars.filter((b) => b.t_s < dur),
		beats: chart.beats.filter((b) => b.t_s < dur),
		chips: chart.chips.filter((c) => c.part !== "bgm").map((c) => ({
			t_s: c.t_s, part: c.part,
			file: chart.wavs.get(c.wav)!.file,
		})),
	}));
	return `${id.padEnd(38)} ${dur.toFixed(0).padStart(4)} s  `
		+ `${chart.chips.length} chips, ${files.length} files`
		+ (missing ? `, ${missing} MISSING` : "");
}

/* the shell: every song under the charts folder */
async function build_main(argv: string[]): Promise<void>
{
	/* 1. the two folders */
	const [charts, out_root] = argv;

	if (!charts || !out_root)
	{
		console.error("usage: node tools/truth_build.ts <charts> <out>");
		process.exit(2);
	}
	/* 2. every song not built yet */
	for (const s of build_find_songs(charts))
	{
		if (existsSync(join(out_root, basename(s.dir).replace(/_GB$/, ""),
			"labels.json")))
			continue;
		console.log(await build_song(s.dir, s.chart, out_root));
	}
}

await build_main(process.argv.slice(2));
