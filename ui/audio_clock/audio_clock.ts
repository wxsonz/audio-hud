// ui/audio_clock: the clock itself: messages from the page in, PCM into the
// engine(s), timers armed while there is something to say.
import
{
	engine_create, engine_hops, engine_is_silent, engine_push, engine_reset,
	engine_set_align, engine_set_gain_db, engine_set_smooth, engine_take_cols,
	engine_take_lanes, engine_take_odf,
} from "../../dsp/engine/index.ts";
import
{
	transfer_create, transfer_push_a, transfer_push_b,
} from "../../dsp/transfer/index.ts";
import { TONE_SMOOTH } from "../../shared/index.ts";
import type { t_to_worker } from "../../shared/index.ts";
import { clock_pump } from "./audio_clock_pump.ts";
import { clock_ticks_arm } from "./audio_clock_ticks.ts";
import type
{
	t_clock, t_clock_deps, t_clock_state, t_pump,
} from "./audio_clock_types.ts";

/* the engine's output while silent is blank columns, zero onsets and empty
 * lane points: drop them so they do not pile up while the timers sleep */
function clock_drop_silent_output(c: t_clock_state): void
{
	engine_take_cols(c.eng);
	engine_take_odf(c.eng);
	engine_take_lanes(c.eng);
}

/* PCM of the track stream */
function clock_on_track(c: t_clock_state, pcm: Float32Array): void
{
	if (c.paused)
		return;
	/* 1. the engine, timed for the DSP load */
	const t0 = c.deps.now_ms();
	const h0 = engine_hops(c.eng);

	engine_push(c.eng, pcm);
	/* raw (uncompensated): the curve is Easy Effects alone */
	if (c.xfer)
		transfer_push_a(c.xfer, pcm);
	c.ms_acc += c.deps.now_ms() - t0;
	c.hop_acc += engine_hops(c.eng) - h0;
	/* 2. silent: nothing to post; sound: make sure the timers run */
	if (engine_is_silent(c.eng))
		clock_drop_silent_output(c);
	else
		clock_ticks_arm(c);
}

/* PCM of the heard stream (after Easy Effects) */
function clock_on_heard(c: t_clock_state, pcm: Float32Array): void
{
	if (c.paused)
		return;
	if (c.heard_eng)
		engine_push(c.heard_eng, pcm);
	if (c.xfer)
		transfer_push_b(c.xfer, pcm);
	/* the heard stream may carry sound while the track stream is silent */
	if (pcm.some((v) => v !== 0))
		clock_ticks_arm(c);
}

/* "tap=track" · "tap=heard" · "tap=apps&only=spotify" ... */
function clock_start(c: t_clock_state, query: string): void
{
	const g = ++c.gen;
	const p: t_pump =
	{
		url: `/pcm?${query}`,
		on_chunk: (pcm) => clock_on_track(c, pcm),
		alive: () => g === c.gen,
		status: (s) => c.deps.post({ t: "status", which: "track", ...s }),
	};

	void clock_pump(c.deps, p);
}

function clock_set_heard(c: t_clock_state, on: boolean): void
{
	/* 1. open: a spectrum-less engine and the transfer estimator */
	if (on && !c.heard_eng)
	{
		c.heard_eng = engine_create({ spectral: false });
		c.xfer = transfer_create();
		const g = ++c.heard_gen;
		const p: t_pump =
		{
			url: "/pcm?tap=heard",
			on_chunk: (pcm) => clock_on_heard(c, pcm),
			alive: () => g === c.heard_gen,
			status: (s) => c.deps.post({ t: "status", which: "heard", ...s }),
		};

		void clock_pump(c.deps, p);
	}
	/* 2. close: the old pump stops at its next read */
	else if (!on && c.heard_eng)
	{
		c.heard_gen++;
		c.heard_eng = null;
		c.xfer = null;
		c.deps.post({ t: "status", which: "heard", state: "off" });
	}
}

/* the smoothing of tone and balance, by its name in TONE_SMOOTH; a name not
 * there is the default (the page's store can hold anything) */
function clock_set_smooth(c: t_clock_state, name: string): void
{
	const row = TONE_SMOOTH.find(([n]) => n === name) ?? TONE_SMOOTH[0];

	engine_set_smooth(c.eng, { lt_s: row[1], bal_s: row[2], feat_s: row[3] });
}

/* a message from the page: apply it, then wake the timers so it is answered */
function clock_handle(c: t_clock_state, msg: t_to_worker): void
{
	/* 1. apply */
	switch (msg.t)
	{
		case "start":
			clock_start(c, msg.q);
			break;
		case "reset":
			engine_reset(c.eng);
			if (c.heard_eng)
				engine_reset(c.heard_eng);
			break;
		case "gain":
			engine_set_gain_db(c.eng, msg.db);
			break;
		case "pause":
			c.paused = msg.on;
			break;
		case "heard":
			clock_set_heard(c, msg.on);
			break;
		case "smooth":
			clock_set_smooth(c, msg.name);
			break;
		case "align":
			engine_set_align(c.eng, msg.on);
			break;
	}
	/* 2. answer */
	clock_ticks_arm(c);
}

export function clock_create(deps: t_clock_deps): t_clock
{
	/* 1. the state: one engine for the track, none for the heard stream */
	const c: t_clock_state =
	{
		deps,
		eng: engine_create({}),
		heard_eng: null,
		xfer: null,
		paused: false,
		gen: 0,
		heard_gen: 0,
		ms_acc: 0,
		hop_acc: 0,
		last_load_at: deps.now_ms(),
		cancels: [],
		idle:
		{
			sent_stats: null,
			sent_radar: null,
			sent_tempo: null,
			same_stats: false,
			same_radar: false,
			same_tempo: false,
		},
	};

	/* 2. the one entry point */
	return { handle: (msg) => clock_handle(c, msg) };
}
