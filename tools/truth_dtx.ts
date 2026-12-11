// A DTX chart (a rhythm game's guitar / bass chart) read as ground truth: the
// time of every bar and beat, the tempo changes, and the sound chips with
// their times. Pure: text in, timeline out. Used by tools/truth_build.ts.

/* a sound chip: which WAV slot plays when, and on which part */
export type t_dtx_chip =
{
	t_s: number;
	wav: string;
	part: "bgm" | "guitar" | "bass" | "auto";
};

export type t_dtx_wav = { file: string; volume: number; pan: number };

export type t_dtx_bar = { t_s: number; beats: number; bpm: number };

export type t_dtx =
{
	title: string;
	artist: string;
	wavs: Map<string, t_dtx_wav>;
	bars: t_dtx_bar[];
	/* every quarter note: its time and its place in its bar (0 = beat 1) */
	beats: { t_s: number; in_bar: number }[];
	chips: t_dtx_chip[];
	/* every tempo that is set, in chart order */
	tempos: { t_s: number; bpm: number }[];
};

type t_dtx_line = { measure: number; channel: string; data: string };

type t_dtx_head =
{
	title: string;
	artist: string;
	bpm: number;
	base_bpm: number;
	bpm_table: Map<string, number>;
	wavs: Map<string, t_dtx_wav>;
	lines: t_dtx_line[];
};

/* a tempo or sound object inside one bar, at 0..1 of the bar */
type t_dtx_obj = { pos: number; channel: string; id: string };

/* channels whose objects are sounds, by part (DTXMania's channel table):
 * guitar 20-27 and the five-lane extras, bass A0-A7 and its extras, the
 * autoplay sound channels 61-92; wailing and long-note ends make no sound */
function dtx_part_of(channel: string): t_dtx_chip["part"] | null
{
	/* 1. the channel number decides */
	const c = parseInt(channel, 16);

	if (channel === "01")
		return "bgm";
	if ((c >= 0x20 && c <= 0x27) || (c >= 0x93 && c <= 0x9f)
		|| (c >= 0xa9 && c <= 0xaf) || (c >= 0xd0 && c <= 0xd3))
		return "guitar";
	if ((c >= 0xa0 && c <= 0xa7) || c === 0xc5 || c === 0xc6
		|| (c >= 0xc8 && c <= 0xcf) || (c >= 0xda && c <= 0xdf)
		|| (c >= 0xe1 && c <= 0xe8))
		return "bass";
	if (c >= 0x61 && c <= 0x92)
		return "auto";
	return null;
}

/* the header values and the bar lines of the text */
function dtx_read_head(text: string): t_dtx_head
{
	const head: t_dtx_head = {
		title: "", artist: "", bpm: 120, base_bpm: 0, bpm_table: new Map(),
		wavs: new Map(), lines: [],
	};
	const wav = (id: string): t_dtx_wav =>
	{
		let w = head.wavs.get(id);

		if (!w)
		{
			w = { file: "", volume: 100, pan: 0 };
			head.wavs.set(id, w);
		}
		return w;
	};

	/* 1. every "#NAME value" or "#NAME: value" line; ";" starts a comment */
	for (const raw of text.split(/\r?\n/))
	{
		const m = raw.match(/^#([0-9A-Za-z_]+)[:\s]\s*([^;]*)/);

		if (!m)
			continue;
		const name = m[1].toUpperCase(), value = m[2].trim();
		const bar = name.match(/^([0-9]{3})([0-9A-F]{2})$/);

		if (bar)
			head.lines.push({
				measure: Number(bar[1]), channel: bar[2], data: value,
			});
		else if (name === "TITLE")
			head.title = value;
		else if (name === "ARTIST")
			head.artist = value;
		else if (name === "BPM")
			head.bpm = Number(value);
		else if (name === "BASEBPM")
			head.base_bpm = Number(value);
		else if (/^BPM[0-9A-Z]{2}$/.test(name))
			head.bpm_table.set(name.slice(3), Number(value));
		else if (/^WAV[0-9A-Z]{2}$/.test(name))
			wav(name.slice(3)).file = value;
		else if (/^(VOLUME|WAVVOL)[0-9A-Z]{2}$/.test(name))
			wav(name.slice(-2)).volume = Number(value);
		else if (/^(PAN|WAVPAN)[0-9A-Z]{2}$/.test(name))
			wav(name.slice(-2)).pan = Number(value);
	}
	return head;
}

/* the objects of one bar line: N two-character ids spread evenly over it */
function dtx_objects(line: t_dtx_line): t_dtx_obj[]
{
	const out: t_dtx_obj[] = [];
	const n = Math.floor(line.data.replace(/\s/g, "").length / 2);
	const data = line.data.replace(/\s/g, "").toUpperCase();

	for (let i = 0; i < n; i++)
	{
		const id = data.slice(2 * i, 2 * i + 2);

		if (id !== "00")
			out.push({ pos: i / n, channel: line.channel, id });
	}
	return out;
}

/* at one place in a bar a tempo counts first, then the sounds and marks */
function dtx_rank(o: t_dtx_obj): number
{
	return o.channel === "03" || o.channel === "08" ? 0 : 1;
}

/* the tempo an object of channel 03 (hex BPM) or 08 (table) sets */
function dtx_tempo_of(o: t_dtx_obj, head: t_dtx_head): number
{
	if (o.channel === "03")
		return parseInt(o.id, 16);
	return (head.bpm_table.get(o.id) ?? NaN) + head.base_bpm;
}

/* read a chart: bars, tempos and sound chips with their times in seconds */
export function dtx_parse(text: string): t_dtx
{
	const head = dtx_read_head(text);
	const out: t_dtx = {
		title: head.title, artist: head.artist, wavs: head.wavs, bars: [],
		beats: [], chips: [], tempos: [],
	};
	let t_s = 0, bpm = head.bpm, bar_len = 1;

	/* 1. the lines of each bar */
	const by_bar = new Map<number, t_dtx_line[]>();
	let last = 0;

	for (const l of head.lines)
	{
		by_bar.set(l.measure, [...(by_bar.get(l.measure) ?? []), l]);
		last = Math.max(last, l.measure);
	}
	out.tempos.push({ t_s: 0, bpm });
	/* 2. walk the bars; a bar length (channel 02) holds until the next one */
	for (let bar = 0; bar <= last; bar++)
	{
		const lines = by_bar.get(bar) ?? [];
		const len = lines.find((l) => l.channel === "02");

		if (len)
			bar_len = Number(len.data);
		const objs = lines.filter((l) => l.channel !== "02")
			.flatMap(dtx_objects);
		let pos = 0;

		/* 3. the bar's quarter notes are marks among its objects */
		for (let k = 0; k < 4 * bar_len - 1e-9; k++)
			objs.push({ pos: k / (4 * bar_len), channel: "beat", id: `${k}` });
		objs.sort((a, b) => a.pos - b.pos || dtx_rank(a) - dtx_rank(b));
		out.bars.push({ t_s, beats: 4 * bar_len, bpm });
		/* 4. each object advances the clock at the tempo before it */
		for (const o of objs)
		{
			t_s += ((o.pos - pos) * 4 * bar_len * 60) / bpm;
			pos = o.pos;
			if (o.channel === "beat")
			{
				out.beats.push({ t_s, in_bar: Number(o.id) });
				continue;
			}
			if (o.channel === "03" || o.channel === "08")
			{
				const next = dtx_tempo_of(o, head);

				if (Number.isFinite(next) && next > 0)
				{
					bpm = next;
					out.tempos.push({ t_s, bpm });
					if (o.pos === 0)
						out.bars[out.bars.length - 1].bpm = bpm;
				}
				continue;
			}
			const part = dtx_part_of(o.channel);

			if (part && head.wavs.get(o.id)?.file)
				out.chips.push({ t_s, wav: o.id, part });
		}
		t_s += ((1 - pos) * 4 * bar_len * 60) / bpm;
	}
	return out;
}
