// The rhythm tile: onset function, beat grid, tempo votes and the beat pulse.
import type { t_cell, t_stats, t_tile, t_tile_view }
	from "../../shared/index.ts";
import { BPM_MAX, BPM_MIN, NB, ORATE, PRIOR } from "../../shared/index.ts";
import type { t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import
{
	format_feels_2x, format_num, format_parts, format_signed,
	format_word_tempo,
} from "../format/index.ts";
import { face_cell, face_flag } from "../faces/index.ts";

/* the onset plot and the beat grid show this much of the past */
const SPAN_S = 4;
const BPM_TICKS = [80, 120, 160, 200, 240];

/* the tile's own memory: the time of the last draw (see CONTRACT) */
type t_rhythm_state =
{
	now_ms: number;
};

type t_rhythm_geom =
{
	/* side of the pulse square */
	s: number;
	/* width of the plot and the votes strip */
	wg: number;
	/* height of the votes strip */
	vh: number;
	/* height of the onset plot */
	gh: number;
	/* the y where the onset plot starts */
	top: number;
	/* the centre of the pulse */
	cx: number;
	cy: number;
};

/* A tile wider than high has the pulse beside the plot; a higher one has
 * it in a row above, so the plot and the votes take the whole width. */
function rhythm_geom(d: t_tile_deps): t_rhythm_geom
{
	const dpr = d.surface.dpr();
	const w = d.canvas.width;
	const h = d.canvas.height;

	/* 1. wide: the pulse square at the right, as high as the tile */
	if (h <= w)
	{
		const s = Math.min(h, w * 0.38);
		const vh = Math.max(16 * dpr, h * 0.3);

		return {
			s, wg: w - s - 6 * dpr, vh, gh: h - vh - 3 * dpr, top: 0,
			cx: w - s / 2, cy: h / 2,
		};
	}
	/* 2. high: the pulse in a row of its own, the rest under it */
	const s = Math.min(w * 0.38, h * 0.22);
	const top = s + 4 * dpr;
	const vh = Math.max(16 * dpr, (h - top) * 0.3);

	return {
		s, wg: w, vh, gh: h - top - vh - 3 * dpr, top, cx: w / 2, cy: s / 2,
	};
}

function rhythm_bpm_x(bpm: number, wg: number): number
{
	return ((bpm - BPM_MIN) / (BPM_MAX - BPM_MIN)) * wg;
}

/* the beat period in ms, NaN without a tempo */
function rhythm_period_ms(d: t_tile_deps): number
{
	const tempo = d.feed.tempo();

	if (tempo && lib_is_finite(tempo.period))
		return tempo.period * 1000;
	return NaN;
}

/* the onset value `back` steps ago (0 = newest) */
function rhythm_odf_at(
	odf: { values: Float32Array; count: number }, back: number): number
{
	return odf.values[(odf.count - 1 - back) % odf.values.length];
}

/* the onset function (spectral flux), last 4 s, newest on the right */
function rhythm_draw_odf(d: t_tile_deps, geom: t_rhythm_geom): void
{
	const ctx = d.ctx;
	const dpr = d.surface.dpr();
	const odf = d.feed.odf();
	const accent = d.theme.roles().accent;
	const span = Math.round(ORATE * SPAN_S);
	const have = Math.min(odf.count, odf.values.length);
	let mx = 1e-6;

	/* 1. the maximum of the shown part */
	for (let i = 0; i < Math.min(have, span); i++)
	{
		mx = Math.max(mx, rhythm_odf_at(odf, i));
	}
	/* 2. one column per device pixel, the loudest onset inside it */
	const cols = Math.max(1, Math.floor(geom.wg / dpr));

	for (let j = 0; j < cols; j++)
	{
		const a = Math.floor((j / cols) * span);
		const b = Math.floor(((j + 1) / cols) * span);
		let v = 0;

		for (let k = a; k < b; k++)
		{
			const back = span - 1 - k;

			if (back < have)
				v = Math.max(v, rhythm_odf_at(odf, back));
		}
		const t = v / mx;

		if (t < 0.02)
			continue;
		ctx.fillStyle = d.theme.rgba(accent, 0.3 + 0.7 * t);
		ctx.fillRect(
			j * dpr, geom.top + geom.gh - t * geom.gh, Math.max(1, dpr),
			t * geom.gh);
	}
}

/* a line for each predicted beat in the last 4 s */
function rhythm_draw_grid(
	d: t_tile_deps, geom: t_rhythm_geom, now: number, period: number): void
{
	const beat_wall = d.feed.beat_wall_ms();
	const dpr = d.surface.dpr();
	const window_ms = SPAN_S * 1000;

	/* 1. no tempo or no beat time, no grid */
	if (!lib_is_finite(period) || !lib_is_finite(beat_wall))
		return;
	/* 2. walk back from the newest predicted beat */
	d.ctx.fillStyle = d.theme.rgba(d.theme.roles().fg, 0.3);
	const first = beat_wall + Math.floor((now - beat_wall) / period) * period;

	for (let t = first; t > now - window_ms; t -= period)
	{
		const x = geom.wg - ((now - t) / window_ms) * geom.wg;

		if (x >= 0 && x <= geom.wg)
			d.ctx.fillRect(x, geom.top, Math.max(1, dpr), geom.gh);
	}
}

/* locked in accent, the challenger in warn, the rest dim */
function rhythm_vote_color(d: t_tile_deps, bpm: number): string
{
	const tempo = d.feed.tempo();
	const roles = d.theme.roles();

	if (tempo && bpm === tempo.locked)
		return roles.accent;
	if (tempo && bpm === tempo.challenger && tempo.challengeN > 0)
		return d.theme.warn();
	return d.theme.rgba(roles.subtle, 0.6);
}

/* the tempo votes as bars, one per BPM, and the raw estimate as a line */
function rhythm_draw_votes(d: t_tile_deps, geom: t_rhythm_geom): void
{
	const ctx = d.ctx;
	const dpr = d.surface.dpr();
	const roles = d.theme.roles();
	const tempo = d.feed.tempo();
	const vy = d.canvas.height - geom.vh;
	const room = geom.vh - 9 * dpr;

	/* 1. the strip, and nothing more without a tempo */
	ctx.fillStyle = roles.surface0;
	ctx.fillRect(0, vy, geom.wg, geom.vh);
	if (!tempo)
		return;
	/* 2. a bar per BPM */
	for (let i = 0; i < NB; i++)
	{
		const h = tempo.votes[i] * room;

		if (h < dpr * 0.5)
			continue;
		const bpm = BPM_MIN + i;

		ctx.fillStyle = rhythm_vote_color(d, bpm);
		ctx.fillRect(
			rhythm_bpm_x(bpm, geom.wg), vy + geom.vh - 9 * dpr - h,
			Math.max(1, geom.wg / NB), h);
	}
	/* 3. the raw estimate as a line */
	if (lib_is_finite(tempo.raw))
	{
		ctx.fillStyle = roles.fg;
		ctx.fillRect(
			rhythm_bpm_x(tempo.raw, geom.wg), vy, Math.max(1, dpr), room);
	}
}

/* the BPM ticks under the votes */
function rhythm_draw_ticks(d: t_tile_deps, geom: t_rhythm_geom): void
{
	const ctx = d.ctx;

	ctx.font = d.surface.font(8);
	ctx.fillStyle = d.theme.roles().muted;
	ctx.textBaseline = "bottom";
	ctx.textAlign = "center";
	for (const bpm of BPM_TICKS)
	{
		ctx.fillText(`${bpm}`, rhythm_bpm_x(bpm, geom.wg), d.canvas.height);
	}
}

/* 0..1, 1 on the predicted beat and fading fast after it */
function rhythm_pulse(now: number, beat_wall: number, period: number): number
{
	if (!lib_is_finite(period) || !lib_is_finite(beat_wall))
		return 0;
	const phase = ((((now - beat_wall) % period) + period) % period) / period;

	return Math.exp(-phase * 6);
}

/* the circle that flashes on each predicted beat, with the BPM in it */
function rhythm_draw_pulse(
	d: t_tile_deps, geom: t_rhythm_geom, pulse: number): void
{
	const ctx = d.ctx;
	const dpr = d.surface.dpr();
	const roles = d.theme.roles();
	const stats = d.feed.stats();
	const cx = geom.cx;
	const cy = geom.cy;
	const r = geom.s * 0.4;

	/* 1. the disc */
	ctx.beginPath();
	ctx.arc(cx, cy, r, 0, 2 * Math.PI);
	if (pulse > 0)
		ctx.fillStyle = d.theme.rgba(roles.accent, 0.1 + 0.85 * pulse);
	else
		ctx.fillStyle = roles.surface0;
	ctx.fill();
	ctx.lineWidth = dpr;
	ctx.strokeStyle = roles.surface2;
	ctx.stroke();
	/* 2. the ring that breathes with the pulse */
	ctx.beginPath();
	ctx.arc(cx, cy, r * (0.55 + 0.45 * pulse), 0, 2 * Math.PI);
	ctx.strokeStyle = d.theme.rgba(roles.fg, 0.25 + 0.5 * pulse);
	ctx.stroke();
	/* 3. the BPM */
	ctx.font = d.surface.font(Math.max(9, Math.min(15, r / dpr / 1.8)));
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillStyle = pulse > 0.5 ? roles.bg : roles.fg;
	ctx.fillText(
		stats && lib_is_finite(stats.bpm) ? `${stats.bpm}` : "…", cx, cy);
}

function rhythm_draw(d: t_tile_deps, now: number): void
{
	/* 1. clear, then the plot, the grid and the votes */
	const geom = rhythm_geom(d);
	const period = rhythm_period_ms(d);

	d.ctx.clearRect(0, 0, d.canvas.width, d.canvas.height);
	rhythm_draw_odf(d, geom);
	rhythm_draw_grid(d, geom, now, period);
	rhythm_draw_votes(d, geom);
	rhythm_draw_ticks(d, geom);
	/* 2. the pulse */
	const pulse = rhythm_pulse(now, d.feed.beat_wall_ms(), period);

	rhythm_draw_pulse(d, geom, pulse);
}

/* the line under the tempo: listening, holding a challenger, or locked */
function rhythm_state_html(d: t_tile_deps, s: t_stats): string
{
	const feels = format_feels_2x(d.feed.tempo());

	if (!lib_is_finite(s.bpm))
		return "<i>listening…</i>";
	if (s.challengeN > 0)
		return `<i>holding · ${s.challenger}?</i>`;
	if (lib_is_finite(feels))
		return `<i>locked · feels</i> ${feels}`;
	return "<i>locked</i>";
}

function rhythm_view(d: t_tile_deps, s: t_stats): t_tile_view
{
	const locked = lib_is_finite(s.bpm);
	const em = locked ? format_parts(format_word_tempo(s.bpm)) : [];
	const bpm = locked ? `${s.bpm} <i>BPM</i>` : "";
	const state = rhythm_state_html(d, s);

	return {
		em,
		nums: [bpm, state, `<i>raw</i> ${format_num(s.bpmRaw)}`],
		level: 0,
	};
}

/* seconds until the next predicted beat, from the time of the last draw */
function rhythm_beat_in_s(d: t_tile_deps, now: number): number
{
	const tempo = d.feed.tempo();
	const beat_wall = d.feed.beat_wall_ms();

	if (!lib_is_finite(beat_wall) || !tempo || !lib_is_finite(tempo.period))
		return NaN;
	const period = tempo.period * 1000;

	return ((((beat_wall - now) % period) + period) % period) / 1000;
}

/* the two strongest votes, as indexes into the vote array */
function rhythm_top_votes(d: t_tile_deps): number[]
{
	const tempo = d.feed.tempo();

	if (!tempo)
		return [];
	const votes = tempo.votes;

	return [...votes.keys()].sort((a, b) => votes[b] - votes[a]).slice(0, 2);
}

/* the half and double tempo, "–" where the engine does not track it */
function rhythm_half_double(bpm: number): string
{
	const half = bpm / 2 >= BPM_MIN ? (bpm / 2).toFixed(0) : "–";
	const double = bpm * 2 <= BPM_MAX ? `${bpm * 2}` : "–";

	return `${half}/${double}`;
}

function rhythm_cell_vote(d: t_tile_deps, top: number[], k: number): t_cell
{
	const tempo = d.feed.tempo();
	const i = top[k];

	if (i === undefined || !tempo)
		return face_cell("vote", "–", "", 3);
	const strength = tempo.votes[i];
	const name = strength > 0.05 ? `${BPM_MIN + i}` : "–";

	return face_cell("vote", name, strength.toFixed(2), 3);
}

function rhythm_cells(d: t_tile_deps, s: t_stats, now: number): t_cell[]
{
	/* 1. what several cells share */
	const locked = lib_is_finite(s.bpm);
	const tempo = d.feed.tempo();
	const feels = format_feels_2x(tempo);
	const period = rhythm_period_ms(d);
	const beat_in = rhythm_beat_in_s(d, now);
	const top = rhythm_top_votes(d);
	let flag = "<i>listening</i>";

	if (locked && s.challengeN > 0)
		flag = `<s>holding ${s.challenger}?</s>`;
	else if (locked)
		flag = "<b>locked</b>";
	/* 2. the cells, most important first within a priority */
	return [
		face_cell("BPM", locked ? `<b>${s.bpm}</b>` : "…", "", 0),
		face_flag(flag, 1),
		face_cell("conf", format_num(s.bpmConf, 2), "", 1),
		face_cell(
			"feels", lib_is_finite(feels) ? `<b>${feels}</b>` : "1×", "", 1),
		face_cell("raw", format_num(s.bpmRaw), "", 2),
		face_cell(
			"swing", lib_is_finite(s.swing) ? `${s.swing.toFixed(0)}%` : "–",
			"", 2),
		face_cell("meter", `${s.meter}/4`, "", 2),
		face_cell("onsets", format_num(s.onsetRate), "/s", 2),
		face_cell("peak", String(s.onsetPeak), "/s", 3),
		face_cell("±", format_num(s.stability, 2), "", 3),
		face_cell("½/2×", locked ? rhythm_half_double(s.bpm) : "–", "", 3),
		face_cell(
			"period", lib_is_finite(period) ? period.toFixed(0) : "–", "ms", 3),
		face_cell(
			"next", lib_is_finite(beat_in) ? beat_in.toFixed(2) : "–", "s", 3),
		face_cell("offset", format_signed(d.view.offset_ms(), 0), "ms", 3),
		rhythm_cell_vote(d, top, 0),
		rhythm_cell_vote(d, top, 1),
	];
}

function rhythm_readout(d: t_tile_deps, x: number, y: number): string
{
	const geom = rhythm_geom(d);
	const tempo = d.feed.tempo();

	const on_pulse = y < geom.top || x >= geom.wg;

	/* 1. the votes strip: the BPM under the pointer */
	if (y > d.canvas.height - geom.vh && !on_pulse && tempo)
	{
		const bpm = Math.round(BPM_MIN + (x / geom.wg) * (BPM_MAX - BPM_MIN));
		const i = lib_clamp(bpm - BPM_MIN, 0, NB - 1);

		return `${bpm} BPM · vote ${tempo.votes[i].toFixed(2)} · `
			+ `prior ${PRIOR[i].toFixed(2)} (likes ~140 and common tempos)`
			+ " · lock needs 2 s and +15%";
	}
	/* 2. the onset plot */
	if (!on_pulse)
	{
		return "onset function (spectral flux) for the last 4 s"
			+ " · lines = predicted beat grid";
	}
	/* 3. the pulse */
	const offset = format_signed(d.view.offset_ms(), 0);

	return "pulse flashes on each predicted beat · visual offset "
		+ `${offset} ms (, and . to shift by 5)`;
}

export function tile_rhythm_make(d: t_tile_deps): t_tile
{
	/* 1. the time of the last draw is all the tile remembers */
	const state: t_rhythm_state = { now_ms: NaN };

	/* 2. the tile */
	return {
		id: d.id,
		speed: "fast",
		draw: (now_ms) =>
		{
			state.now_ms = now_ms;
			rhythm_draw(d, now_ms);
		},
		view: (s) => rhythm_view(d, s),
		cells: (s) => rhythm_cells(d, s, state.now_ms),
		readout: (x, y) => rhythm_readout(d, x, y),
	};
}
