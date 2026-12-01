// ui/audio_clock: the three output timers (16 ms, 100 ms, 500 ms) and the
// idle rule that stops them while the engine is silent and nothing differs.
// Moved from worker.ts lines 81-108 (the three setIntervals).
import
{
	engine_is_silent, engine_long_term_db, engine_radar, engine_snapshot,
	engine_take_cols, engine_take_lanes, engine_take_odf, engine_tempo_view,
} from "../../dsp/engine/index.ts";
import { transfer_update } from "../../dsp/transfer/index.ts";
import type { t_clock_state } from "./audio_clock_types.ts";

const COLS_MS = 16;
const STATS_MS = 100;
const TEMPO_MS = 500;

/* a text that is equal when two values would look the same to the page */
function clock_key(v: unknown): string
{
	return JSON.stringify(v, (_k, x: unknown) =>
	{
		if (x instanceof Float32Array)
			return Array.from(x);
		if (typeof x === "number" && !Number.isFinite(x))
			return String(x);
		return x;
	});
}

/* silent and every kind of post found equal: nothing left to say */
function clock_check_idle(c: t_clock_state): void
{
	if (!engine_is_silent(c.eng))
		return;
	if (c.idle.same_stats && c.idle.same_radar && c.idle.same_tempo)
		clock_ticks_disarm(c);
}

/* ~60 Hz: new spectrogram columns, radar state, onset function. While silent
 * the columns are not posted (the picture holds, decision 007); the radar is
 * posted only when it still moves. */
function clock_tick_cols(c: t_clock_state): void
{
	/* 1. columns with their radar and onset values */
	const cols = engine_take_cols(c.eng);

	if (cols)
	{
		c.deps.post({ t: "cols", ...cols },
			[cols.db.buffer, cols.dx.buffer, cols.dy.buffer] as ArrayBuffer[]);
		const r = engine_radar(c.eng);

		c.deps.post({ t: "radar", x: r.x, y: r.y, lev: r.lev });
		const o = engine_take_odf(c.eng);

		if (o)
			c.deps.post({ t: "odf", v: o }, [o.buffer as ArrayBuffer]);
		c.idle.sent_radar = null;
		c.idle.same_radar = false;
	}
	else if (engine_is_silent(c.eng))
	{
		/* 2. silent: the radar only when it differs from the last post */
		const r = engine_radar(c.eng);
		const key = clock_key(r);

		c.idle.same_radar = key === c.idle.sent_radar;
		if (!c.idle.same_radar)
		{
			c.idle.sent_radar = key;
			c.deps.post({ t: "radar", x: r.x, y: r.y, lev: r.lev });
		}
	}
	clock_check_idle(c);
}

/* 10 Hz: numbers, lane samples, DSP load */
function clock_tick_stats(c: t_clock_state): void
{
	/* 1. the load since the last tick */
	const now = c.deps.now_ms();
	const load = c.ms_acc / Math.max(1, now - c.last_load_at);
	const dsp_ms = c.hop_acc ? c.ms_acc / c.hop_acc : 0;
	const silent = engine_is_silent(c.eng);

	c.ms_acc = 0;
	c.hop_acc = 0;
	c.last_load_at = now;
	/* 2. the numbers; the audio time `t` and the load change with every
	 * chunk even when nothing is heard, so they do not count as a difference */
	const h = c.heard_eng ? engine_snapshot(c.heard_eng) : null;
	const s = engine_snapshot(c.eng);
	const lt = engine_long_term_db(c.eng);
	const heard = h
		? { M: h.M, S: h.S, I: h.I, TP: h.TP, TPmax: h.TPmax }
		: null;
	const key = clock_key({ s: { ...s, t: 0 }, lt, heard });

	if (!silent)
	{
		c.idle.sent_stats = null;
		c.idle.same_stats = false;
	}
	else
	{
		c.idle.same_stats = key === c.idle.sent_stats;
	}
	if (!c.idle.same_stats)
	{
		if (silent)
			c.idle.sent_stats = key;
		c.deps.post({ t: "stats", s, lt, x: { load, dspMs: dsp_ms, heard } },
			[lt.buffer as ArrayBuffer]);
	}
	/* 3. lane points (the PCM handler drops them while silent) */
	const lanes = engine_take_lanes(c.eng);

	if (lanes.length)
		c.deps.post({ t: "lane", v: lanes });
	clock_check_idle(c);
}

/* 2 Hz: tempo votes / beat grid, Easy Effects transfer curve */
function clock_tick_tempo(c: t_clock_state): void
{
	/* 1. the beat clock `sinceBeat` grows with audio time, not with news */
	const tempo = engine_tempo_view(c.eng);
	const r = c.xfer ? transfer_update(c.xfer) : null;
	const silent = engine_is_silent(c.eng);
	const key = clock_key({ ...tempo, sinceBeat: 0, r });

	if (!silent)
	{
		c.idle.sent_tempo = null;
		c.idle.same_tempo = false;
	}
	else
	{
		c.idle.same_tempo = key === c.idle.sent_tempo;
	}
	if (!c.idle.same_tempo)
	{
		if (silent)
			c.idle.sent_tempo = key;
		c.deps.post({ t: "tempo", ...tempo });
		if (r)
			c.deps.post({ t: "ee", h: r.h, coh: r.coh, delayMs: r.delayMs });
	}
	clock_check_idle(c);
}

/* start the three timers when none runs */
export function clock_ticks_arm(c: t_clock_state): void
{
	if (c.cancels.length)
		return;
	c.ms_acc = 0;
	c.hop_acc = 0;
	c.last_load_at = c.deps.now_ms();
	c.idle.same_stats = false;
	c.idle.same_radar = false;
	c.idle.same_tempo = false;
	c.cancels = [
		c.deps.every(COLS_MS, () => clock_tick_cols(c)),
		c.deps.every(STATS_MS, () => clock_tick_stats(c)),
		c.deps.every(TEMPO_MS, () => clock_tick_tempo(c)),
	];
}

export function clock_ticks_disarm(c: t_clock_state): void
{
	for (const cancel of c.cancels)
		cancel();
	c.cancels = [];
}
