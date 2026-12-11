// ui/lane: the lane's text (title, numbers, right side). Pure: it reads the
// views and the values it is given and writes nothing.
import type {
	t_chain_app, t_sources, t_stats, t_tempo_view,
} from "../../shared/index.ts";
import type { t_stream_state } from "../../shared/ui_context.ts";
import {
	format_escape, format_feels_2x, format_key_short, format_mmss, format_num,
	format_signed,
} from "../format/index.ts";
import type { t_lane_text, t_lane_text_input } from "./lane_types.ts";
import { lane_status } from "./lane_status.ts";

export function lane_text(input: t_lane_text_input): t_lane_text
{
	/* 1. the title and the artist: plain text, the page sets them as such */
	const now = input.player.now();
	const title = now.title || "audio-hud";
	const artist = now.title ? ` — ${now.artist ?? ""}` : "";

	/* 2. the status line: what is wrong now, if anything */
	const status = lane_status({
		stream: input.stream,
		chain: input.player.chain(),
		now,
		sources: input.player.sources(),
		heard: input.stats?.heard ?? false,
	});

	return {
		title,
		artist,
		nums_html: lane_nums(input.stats, input.tempo),
		right_html: lane_right(input),
		status,
	};
}

/* The parts of one side of the lane, one span each: the page shows a part
 * whole or not at all, the first ones first (style.css, #lNums, #laneR). */
function lane_parts(parts: string[]): string
{
	return parts.filter((p) => p !== "")
		.map((p) => `<span>${p}</span>`).join("");
}

/* the numbers after the title, and the clip count in red */
function lane_nums(stats: t_stats | null, tempo: t_tempo_view | null): string
{
	const bits = stats !== null && stats.heard ? lane_bits(stats, tempo) : [];
	const clip = stats?.clips
		? `<span class="clip">clips ${stats.clips}</span>`
		: "";

	return lane_parts([...bits, clip]);
}

function lane_bits(s: t_stats, tempo: t_tempo_view | null): string[]
{
	/* 1. the loudness and the peaks */
	const parts = [
		`<i>I</i> ${format_num(s.I)}`, `<i>TP</i> ${format_num(s.TPmax)}`,
		`<i>LRA</i> ${format_num(s.LRA)}`, `<i>PLR</i> ${format_num(s.PLR)}`,
	];

	/* 2. the tempo, with its double-time word when it feels 2x */
	if (Number.isFinite(s.bpm))
	{
		const doubled = format_feels_2x(tempo);
		const twice = Number.isFinite(doubled) ? `<i>→</i>${doubled}` : "";

		parts.push(`<i>·</i> ${s.bpm}${twice} <i>BPM</i>`);
	}
	/* 3. the key, when it is heard clearly */
	if (s.key && s.keyScore > 0.5)
		parts.push(`<i>·</i> ${format_key_short(s.key)} ${s.camelot}`);
	return parts;
}

/* the right side: time, tap word, gain, PAUSED, other apps, EE facts */
function lane_right(input: t_lane_text_input): string
{
	/* 1. the player's facts; 2. the words for them */
	const { player, view } = input;
	const now = player.now();
	const pos = player.track_pos_s();
	const time = Number.isFinite(pos) && now.length
		? `${format_mmss(pos)}/${format_mmss(now.length)}`
		: "";
	const gain = player.gain_db();
	const gain_txt = gain ? ` ${format_signed(gain)}<i>dB</i>` : "";
	const paused = view.paused() ? "PAUSED" : "";
	const tap = lane_tap_word(input.stream, player.sources());

	/* the update note first: it is short, and the last parts go first */
	return lane_parts([
		input.update_html, time, `${format_escape(tap)}${gain_txt}`,
		paused, lane_others(input), ...lane_ee(input),
	]);
}

/* which sound is measured: the stream's own state, the chosen apps, the tap */
function lane_tap_word(stream: t_stream_state, sources: t_sources): string
{
	/* 1. not live: the worker's own state word */
	if (stream.track !== "live")
		return stream.track;
	/* 2. only or all but some apps */
	if (sources.mode === "only")
		return `only ${sources.apps.join("+")}`;
	if (sources.mode === "except")
		return `all − ${sources.apps.join(", ")}`;
	/* 3. the tap point: before or after Easy Effects */
	if (stream.tap === "track")
		return "pre-EE";
	if (stream.tap === "heard")
		return "post-EE";
	return stream.tap;
}

/* other playing apps mixed into the measure, when Spotify is measured too */
function lane_others(input: t_lane_text_input): string
{
	const { player } = input;
	const others = player.mixed_others();
	const apps = player.apps();
	const sources = player.sources();
	const spotify = apps.some((a) =>
		/spotify/i.test(a.app) && !a.corked && lane_measured(sources, a));

	if (others.length === 0 || !spotify)
		return "";
	return `<span class="clip">+${format_escape(others.join(","))}</span>`;
}

/* whether the measure takes this app: all, or only/except the listed ones */
function lane_measured(sources: t_sources, a: t_chain_app): boolean
{
	if (sources.mode === "all")
		return true;
	const listed = sources.apps.some((k) =>
		k === a.app.toLowerCase() || k === a.node.toLowerCase());

	return (sources.mode === "only") === listed;
}

/* CHAIN hidden in nerd mode: say why and keep the PipeWire facts that matter */
function lane_ee(input: t_lane_text_input): string[]
{
	/* 1. only in nerd mode, and only while CHAIN is hidden */
	const { player, view } = input;
	const chain = player.chain();

	if (view.nerd_level() < 1 || player.ee_active() || chain === null)
		return [];
	/* 2. the Easy Effects state */
	const state = format_escape(String(chain.ee?.state ?? "off"));
	const parts = [`<i>EE</i> ${state}`];
	/* 3. the quantum, with the default when it differs, and the xruns */
	const q = chain.graph;

	if (q)
	{
		const off = q.quantum !== q.defaultQuantum
			? `<span class="clip">≠${q.defaultQuantum}</span>`
			: "";

		parts.push(`<i>q</i>${q.quantum}${off}`
			+ ` <i>xruns</i> ${chain.sink?.xruns ?? 0}`);
	}
	return parts;
}
