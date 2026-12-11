// The help and the track card: pure strings.
import
{
	format_escape, format_num, format_signed,
} from "../format/index.ts";
import { lib_is_finite } from "../../lib/index.ts";
import type { t_card_input, t_diag_input } from "./controls_types.ts";

/* the first-run tip: shown once, for six seconds */
export const HINT_TEXT =
	"? keys · right-click menu · drag a module to move it, its edge to resize";

/* one row of the help: the keys (or a word: drag, hover) and what they do;
 * a row with no keys goes on across the whole card */
type t_help_row = [keys: string[], text: string];
/* a card: its title, a dim note after it, its rows */
type t_help_card = [title: string, note: string, rows: t_help_row[]];

const HELP_HEAD = "measured on the audio clock in a worker "
	+ "· every number names its tap";
const HELP_CLOSE = "? or Esc closes · right-click for every control";

/* the cards, in reading order: they fill as many columns as fit */
const HELP_CARDS: t_help_card[] = [
	["look around", "", [
		[["n"], "nerd: visuals → numbers → numbers + visuals"],
		[["h", "l"], "focus a module"],
		[["j", "k"], "deeper / shallower"],
		[["Esc"], "back to glance"],
		[["?"], "this help"],
	]],
	["sound", "", [
		[["a"], "tap: pre-EE ↔ post-EE"],
		[["f"], "sources: one app, several, or all but some"],
		[[",", "."], "beat offset −/+ 5 ms"],
		[["space"], "pause"],
		[["p", "t"], "palette · tilt"],
		[["[", "]"], "gain −/+ 6 dB"],
		[["r"], "reset stats"],
		[["c"], "copy a track card"],
		[["D"], "copy diagnostics for a bug report (no titles)"],
	]],
	["layout", "saved per place in ~/.config/audio-hud", [
		[["1–4"], "switch layout: mix · theory · groove · everything"],
		[["s"], "swap the focused visualizer (or double-click it)"],
		[["H", "L"], "move it left / right (it trades places)"],
		[["+", "x"], "add a visualizer after it / remove it"],
		[["<", ">"], "narrower / wider"],
		[["o"], "only in nerd mode"],
		[["v"], "stack: auto (window shape) → side → top to bottom"],
		[["g"], "lines 1–4: rows (columns when top to bottom); "
			+ "a dragged layout is dealt into lines again"],
		[["R"], "reset this layout"],
	]],
	["mouse", "", [
		[["drag"], "a module's middle: centre swaps, edge splits"],
		[["drag"], "a module's edge: resize it (24 × 24 grid)"],
		[["double-click"], "swap the module"],
		[["hover"], "anything: its value and what it means"],
		[["right-click"], "the menu: every control"],
	]],
	["visualizers", "", [
		[[], "spectrogram · stereo radar · loudness · rhythm · tone · "
			+ "balance · stereo width · harmony · track radar · chain"],
		[["chord functions"], "roman numerals coloured by job: tonic · "
			+ "subdominant · dominant · borrowed; named loops (王道進行, "
			+ "丸サ進行, Axis, ii–V–I…)"],
		[["scale · mode"], "12 degrees above the tonic, mode outlined, its "
			+ "colour note lit (Dorian = raised 6th)"],
		[["rhythm necklace"], "one bar per layer on a circle: low · mid · "
			+ "high; clave, tresillo, dembow, E(k,n)"],
	]],
];

/* the visualizers' rows name a module, not a key: a word, not a key cap */
const HELP_TERMS = "visualizers";

/* one row: the key caps (or the term), then the text */
function help_row_html(row: t_help_row, terms: boolean): string
{
	const [keys, text] = row;
	const what = `<span>${format_escape(text)}</span>`;

	if (keys.length === 0)
		return `<span class="hw">${format_escape(text)}</span>`;
	const caps = keys.map((k) => terms
		? `<i>${format_escape(k)}</i>`
		: `<kbd>${format_escape(k)}</kbd>`).join("");

	return `<span class="hk">${caps}</span>${what}`;
}

/* the help: a head line, then one card per group (ui/page/style.css lays
 * the cards out in as many columns as the window has room for) */
export function controls_help_html(): string
{
	/* 1. the head: the name, what it measures, how to close */
	const head = `<header><b>audio-hud</b><span>${HELP_HEAD}</span>`
		+ `<span class="hx">${format_escape(HELP_CLOSE)}</span></header>`;
	/* 2. the cards */
	const cards = HELP_CARDS.map(([title, note, rows]) =>
	{
		const terms = title === HELP_TERMS;
		const em = note ? ` <em>${format_escape(note)}</em>` : "";
		const body = rows.map((r) => help_row_html(r, terms)).join("");

		return `<section><h4>${title}${em}</h4><div class="hg">${body}</div>`
			+ "</section>";
	}).join("");

	return `${head}<div class="hc">${cards}</div>`;
}

/* "–" for a number that is not finite */
function card_count(v: number, round: boolean): string
{
	if (!lib_is_finite(v))
		return "–";
	if (round)
		return String(Math.round(v));
	return String(v);
}

export function controls_track_card(input: t_card_input): string
{
	/* 1. the loudness part: the tap and the volume compensation */
	const s = input.stats;
	let comp = "";

	if (input.gain_db)
		comp = `, vol comp ${format_signed(input.gain_db)} dB`;
	const loud = `I ${format_num(s.I)} LUFS (${input.tap}${comp})`;

	/* 2. the rest, in the order of the old card */
	const parts = [
		`${input.title} — ${input.artist}`,
		loud,
		`TP ${format_num(s.TPmax)} dBTP`,
		`LRA ${format_num(s.LRA)} LU`,
		`PLR ${format_num(s.PLR)}`,
		`PSR ${format_num(input.psr_mean)}`,
		`DR ${card_count(s.DR, true)}`,
		`${card_count(s.bpm, false)} BPM`,
		`${s.key || "–"} (${s.camelot || "–"})`,
		`${format_num(s.centroid, 0)} Hz centroid`,
		`side ${format_num(s.side * 100, 0)}%`,
	];

	return parts.join(" | ");
}

/* the facts for a bug report: plain text, one fact a line, no track title or
	artist (the privacy rule of copy diagnostics) */
export function controls_diagnostics(input: t_diag_input): string
{
	/* 1. the page, the window, the tap and the sink */
	const sink = input.sink || "–";
	const desc = input.sink_desc ? ` (${input.sink_desc})` : "";
	const hand = input.hand ? " (hand-arranged)" : "";
	const lines = [
		"audio-hud diagnostics",
		`page     ${input.href}`,
		`agent    ${input.user_agent}`,
		`viewport ${input.viewport}`,
		`tap      ${input.tap}`,
		`sink     ${sink}${desc}`,
		`stream   ${input.stream}`,
		`player   ${input.player} · ${input.player_status}`,
		`nerd     ${input.nerd}`,
		`layout   ${input.layout}${hand}`,
	];

	/* 2. the last errors, one line each */
	if (input.errors.length === 0)
		lines.push("errors   none");
	input.errors.forEach((e, i) => lines.push(`error ${i + 1}  ${e}`));
	return lines.join("\n");
}
