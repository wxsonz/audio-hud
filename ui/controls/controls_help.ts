// The help text and the track card: pure strings.
import
{
	format_num, format_signed,
} from "../format/index.ts";
import { lib_is_finite } from "../../lib/index.ts";
import type { t_card_input } from "./controls_types.ts";

/* the keys, one line per row; the last row is completed in the function */
const HELP_LINES: string[] = [
	"<b>audio-hud</b>  measured on the audio clock in a worker "
		+ "· every number names its tap",
	"",
	"<b>keys</b>",
	"n      nerd: visuals → numbers → numbers + visuals",
	"h / l  focus a module     j / k  deeper / shallower",
	"?      this help          Esc    back to glance",
	"a      tap: pre-EE ↔ post-EE      c  copy a track card",
	"f      sources: one app, several, or all but some",
	", / .  beat offset −/+ 5 ms       space  pause",
	"p · t · [ ]  palette · tilt · gain     r  reset stats",
	"",
	"<b>layout</b>  (saved to ~/.config/audio-hud/layout.json)",
	"1–4    switch layout: mix · theory · groove · everything",
	"s      swap the focused visualizer (or double-click it)",
	"H / L  move it left / right (or drag it onto another)",
	"+ / x  add a visualizer after it / remove it",
	"< / >  narrower / wider      o  only in nerd mode",
	"v      stack: auto (window shape) → side → top to bottom",
	"g      lines 1–4: rows (columns when top to bottom)",
	"R      reset this layout",
	"",
	"<b>visualizers</b>",
	"spectrogram · stereo radar · loudness · rhythm · tone",
	"balance · stereo width · harmony · track radar · chain",
	"chord functions  roman numerals coloured by job: tonic",
	"                 subdominant · dominant · borrowed; named",
	"                 loops (王道進行, 丸サ進行, Axis, ii–V–I…)",
	"scale · mode     12 degrees above the tonic, mode outlined,",
	"                 its colour note lit (Dorian = raised 6th)",
	"rhythm necklace  one bar per layer on a circle: low · mid ·",
	"                 high; clave, tresillo, dembow, E(k,n)",
	"hover anything for its value and what it means",];

const HELP_TAIL_OLD = "hover anything for its value and what it means";
const HELP_TAIL_NEW = HELP_TAIL_OLD + " · right-click for every control";

export function controls_help_html(): string
{
	return HELP_LINES.join("\n").replace(HELP_TAIL_OLD, HELP_TAIL_NEW);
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
