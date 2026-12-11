// Tests of ui/lane, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	lane_create, lane_empty, lane_status, lane_text, type t_lane_ui,
	type t_status_input,
} from "../../../ui/lane/index.ts";
import type {
	t_chain, t_chain_ee, t_chain_graph, t_chain_sink, t_lane, t_lane_json,
	t_stats, t_tempo_view,
} from "../../../shared/index.ts";
import { NB } from "../../../shared/index.ts";
import type { t_stream_state, t_theme_view }
	from "../../../shared/ui_context.ts";
import {
	fake_player, fake_surface, fake_theme, fake_view,
} from "../../support/ui_fakes.ts";

type t_image = { data: Uint8ClampedArray; width: number; height: number };
type t_rect = { x: number; y: number; w: number; h: number; style: string };
type t_picture = { image: t_image | null; rects: t_rect[] };
type t_pixel_ctx = {
	fillStyle: string;
	clearRect: () => void;
	createImageData: (w: number, h: number) => t_image;
	putImageData: (img: t_image) => void;
	fillRect: (x: number, y: number, w: number, h: number) => void;
};
type t_clock = { pos: number; playing: boolean };

/* a canvas that keeps the pixels it is given and records the accent bar */
function pixel_canvas(w: number, h: number):
{
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	picture: t_picture;
}
{
	const picture: t_picture = { image: null, rects: [] };
	const ctx: t_pixel_ctx = {
		fillStyle: "",
		clearRect: () => undefined,
		createImageData: (cw, ch) => ({
			data: new Uint8ClampedArray(cw * ch * 4), width: cw, height: ch,
		}),
		putImageData: (img) =>
		{
			picture.image = img;
		},
		fillRect: (x, y, rw, rh) =>
		{
			picture.rects.push({ x, y, w: rw, h: rh, style: ctx.fillStyle });
		},
	};
	const canvas = { width: w, height: h } as unknown as HTMLCanvasElement;

	return {
		canvas,
		ctx: ctx as unknown as CanvasRenderingContext2D,
		picture,
	};
}

/* a lane whose position and playing state the test sets through `clock` */
type t_lane_setup = {
	clock: t_clock;
	w: number;
	h: number;
	length: number;
	theme?: t_theme_view;
};

function make_lane(setup: t_lane_setup):
{ lane: t_lane_ui; picture: t_picture }
{
	/* 1. the canvas, the player on the clock, and the views */
	const { clock } = setup;
	const px = pixel_canvas(setup.w, setup.h);
	const length = setup.length;
	const theme = setup.theme ?? fake_theme();
	const player = {
		...fake_player(),
		now: () => ({ length }),
		track_pos_s: () => clock.pos,
		is_playing: () => clock.playing,
	};
	/* 2. the lane itself */
	const lane = lane_create({
		canvas: px.canvas,
		ctx: px.ctx,
		surface: fake_surface(1),
		theme,
		player,
	});

	return { lane, picture: px.picture };
}

function point(over: Partial<t_lane>): t_lane
{
	return {
		m: -20, s: -20, p: -10, lo: -20, mid: -20, hi: -20, ...over,
	};
}

function alpha_at(img: t_image, x: number, y: number): number
{
	return img.data[(y * img.width + x) * 4 + 3];
}

test("B1 When points arrive while playing, then each lands in the 0.5 s "
	+ "bin of `position - (n - 1 - i) * 0.1`; points under -70 LUFS and "
	+ "bins outside the track are skipped.", () =>
{
	/* 1. three points at 9.8, 9.9 and 10.0 s: the first two share bin 19 */
	const clock: t_clock = { pos: 10, playing: true };
	const { lane } = make_lane({ clock, w: 4, h: 4, length: 30 });

	lane.start_track(30);
	lane.add_points([
		point({ m: -21 }), point({ m: -22 }), point({ m: -23 }),
	]);
	const m = lane.to_json().m;

	assert.equal(m[18], null);
	assert.equal(m[19], -22);
	assert.equal(m[20], -23);
	/* 2. a point under -70 LUFS is not heard */
	lane.add_points([point({ m: -75 })]);
	assert.equal(lane.to_json().m[20], -23);
	/* 3. a point past the end of the track is skipped */
	clock.pos = 30;
	const short = make_lane({ clock, w: 4, h: 4, length: 30 }).lane;

	short.start_track(30);
	short.add_points([point({ m: -30 })]);
	assert.equal(short.to_json().m.every((v) => v === null), true);
});

test("B2 When the ghost has a value where the track has none, then it is "
	+ "drawn at alpha 0.22; played bins at 0.8, unplayed at 0.45; the "
	+ "playhead is a 2 px accent line.", () =>
{
	/* 1. a 4-bin track; own values at bins 0 (played) and 3 (not yet) */
	const clock: t_clock = { pos: 0.2, playing: true };
	const { lane, picture } = make_lane({ clock, w: 4, h: 10, length: 2 });

	lane.start_track(2);
	lane.add_points([point({ m: -20 })]);
	clock.pos = 1.6;
	lane.add_points([point({ m: -20 })]);
	/* 2. the ghost covers every bin; the track's own values win where set */
	const ghost: (number | null)[] = [-20, -20, -20, -20];
	const json: t_lane_json = {
		res: 0.5, m: ghost, lo: ghost, mid: ghost, hi: ghost,
	};

	lane.set_ghost(json);
	clock.pos = 1;
	lane.draw(0, 0);
	/* 3. the alphas along the middle row: own played, ghost, ghost, own */
	const img = picture.image;

	assert.notEqual(img, null);
	const row = 5;
	const alphas = [0, 1, 2, 3].map((x) => alpha_at(img!, x, row));

	assert.deepEqual(alphas, [204, 56, 56, 115]);
	/* 4. the playhead: one bin of 2 px at the position, in the accent */
	assert.deepEqual(picture.rects, [
		{ x: 1, y: 0, w: 2, h: 10, style: "#ffb23c" },
	]);
});

test("B3 Height is clamp((m + 40) / 35, 0.05, 1) of the lane; colour is "
	+ "the lo/mid/hi mix of `theme.rgb` weighted by `10^((band - top) / "
	+ "12)` with mids +4 dB and highs +12 dB.", () =>
{
	/* 1. a quiet bin is a thin bar, a loud one fills the lane */
	const rows_for = (m: number): number[] =>
	{
		const clock: t_clock = { pos: 0.1, playing: true };
		const { lane, picture } = make_lane({
			clock, w: 2, h: 10, length: 0.5,
		});

		lane.start_track(0.5);
		lane.add_points([point({ m })]);
		clock.pos = 0;
		lane.draw(0, 0);
		const img = picture.image!;
		const out: number[] = [];

		for (let y = 0; y < 10; y++)
			if (alpha_at(img, 0, y) > 0)
				out.push(y);
		return out;
	};

	assert.deepEqual(rows_for(-40), [4, 5, 6]);
	assert.deepEqual(rows_for(-5), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	/* 2. the colour: a bin with only lows is red, only highs is blue */
	const bands: t_theme_view = {
		...fake_theme(),
		rgb: (name) => ({
			bg: [0, 0, 0], lo: [255, 0, 0], mid: [0, 255, 0], hi: [0, 0, 255],
		})[name],
	};
	const colour_of = (p: t_lane): number[] =>
	{
		const clock: t_clock = { pos: 0.1, playing: true };
		const { lane, picture } = make_lane({
			clock, w: 2, h: 10, length: 0.5, theme: bands,
		});

		lane.start_track(0.5);
		lane.add_points([p]);
		clock.pos = 0;
		lane.draw(0, 0);
		const o = (5 * 2 + 0) * 4;

		return [0, 1, 2].map((k) => picture.image!.data[o + k]);
	};
	const [lr, lg, lb] = colour_of(point({ lo: 0, mid: -50, hi: -50 }));
	const [hr, hg, hb] = colour_of(point({ lo: -50, mid: -50, hi: 0 }));

	assert.ok(lr > 250 && lg < 2 && lb < 2, `lows: ${lr} ${lg} ${lb}`);
	assert.ok(hb > 250 && hr < 2 && hg < 2, `highs: ${hr} ${hg} ${hb}`);
});

test("B4 lane_text gives the title and — artist, and as parts, one span "
	+ "each: I TP LRA PLR, BPM (with "
	+ "→ double when it feels 2x) and key when heard, clips n in red when "
	+ "any, and on the right mm:ss/mm:ss, the tap word (pre-EE, post-EE, "
	+ "only a+b, all − a, b), the compensation, PAUSED, +other apps, and "
	+ "in nerd mode with CHAIN hidden EE <state> q<quantum> xruns.", () =>
{
	/* 1. a heard track at 90 BPM that feels double time, in a nerd view */
	const votes = new Float32Array(NB);

	votes[180 - 60] = 0.8;
	const tempo = {
		votes, locked: 90, raw: 90, conf: 1, challenger: 0, challengeN: 0,
		period: 0, sinceBeat: 0,
	} as t_tempo_view;
	const stats = {
		heard: true, I: -14.2, TPmax: -1.2, LRA: 6.3, PLR: 12.4, bpm: 90,
		key: "A minor", keyScore: 0.8, camelot: "8A", clips: 2,
	} as t_stats;
	const stream: t_stream_state = {
		track: "live", heard: "on", tap: "track", sink: "", desc: "",
	};
	const chain = {
		ee: { state: "bypass" } as t_chain_ee,
		graph: { quantum: 256, defaultQuantum: 1024 } as t_chain_graph,
		sink: { xruns: 3 } as t_chain_sink,
	} as t_chain;
	const player = {
		...fake_player(),
		now: () => ({ title: "Song", artist: "Band", length: 200 }),
		track_pos_s: () => 12.5,
		gain_db: () => -2,
		sources: () => ({ mode: "all" as const, apps: [] }),
		mixed_others: () => ["firefox"],
		apps: () => [{
			app: "Spotify", node: "spotify", corked: false, volumeDb: null,
		}],
		chain: () => chain,
	};
	const view = {
		...fake_view(),
		nerd_level: () => 1 as const,
		paused: () => true,
	};
	const text = lane_text({
		stats, tempo, stream, player, view, update_html: "",
	});

	/* 2. the title, the artist and the numbers, one span a part */
	assert.equal(text.title, "Song");
	assert.equal(text.artist, " — Band");
	assert.equal(
		text.nums_html,
		"<span><i>I</i> -14.2</span><span><i>TP</i> -1.2</span>"
		+ "<span><i>LRA</i> 6.3</span><span><i>PLR</i> 12.4</span>"
		+ "<span><i>·</i> 90<i>→</i>180 <i>BPM</i></span>"
		+ "<span><i>·</i> A min 8A</span>"
		+ `<span><span class="clip">clips 2</span></span>`);
	/* 3. the right side: time, tap, gain, paused, other apps, EE facts */
	assert.equal(
		text.right_html,
		"<span>0:12/3:20</span><span>pre-EE -2.0<i>dB</i></span>"
		+ "<span>PAUSED</span>"
		+ `<span><span class="clip">+firefox</span></span>`
		+ "<span><i>EE</i> bypass</span><span><i>q</i>256"
		+ `<span class="clip">≠1024</span> <i>xruns</i> 3</span>`);
});

test("B5 readout(x, y): mm:ss · M … LUFS · low/mid/high … dB (last play) "
	+ "for the ghost, not heard yet, or the empty-lane text.", () =>
{
	/* 1. a 100 s track with one own bin at 5.0 s (bin 10) */
	const clock: t_clock = { pos: 5.2, playing: true };
	const { lane } = make_lane({ clock, w: 200, h: 4, length: 100 });

	lane.start_track(100);
	lane.add_points([point({ m: -20, lo: -30, mid: -25, hi: -40 })]);
	assert.equal(lane.readout(10, 0),
		"0:05 · M -20.0 LUFS · low/mid/high -30/-25/-40 dB");
	/* 2. a ghost bin at 5.5 s (bin 11) says it is the last play */
	const ghost: (number | null)[] = new Array(200).fill(null);

	ghost[11] = -30;
	lane.set_ghost({
		res: 0.5, m: ghost, lo: ghost, mid: ghost, hi: ghost,
	});
	assert.equal(lane.readout(11, 0),
		"0:05 · M -30.0 LUFS · low/mid/high -30/-30/-30 dB (last play)");
	/* 3. no value at 6 s, outside the canvas, and no track at all */
	assert.equal(lane.readout(12, 0), "0:06 · not heard yet");
	assert.equal(lane.readout(-1, 0), "");
	assert.equal(lane.readout(200, 0), "");
	const empty = make_lane({ clock, w: 200, h: 4, length: 100 }).lane;

	assert.equal(empty.readout(10, 0),
		"track lane · fills in as the song plays (needs Spotify)");
});

test("B6 to_json equals the old laneJson for the same bins.", () =>
{
	/* 1. one heard bin at 0.6 s (bin 1), with no high band */
	const clock: t_clock = { pos: 0.6, playing: true };
	const { lane } = make_lane({ clock, w: 4, h: 4, length: 2 });

	lane.start_track(2);
	lane.add_points([point({
		m: -20.26, lo: -30.04, mid: -25, hi: NaN,
	})]);
	/* 2. the stored form: 0.1 dB, null where not heard, 0.5 s per bin */
	assert.deepEqual(lane.to_json(), {
		res: 0.5,
		m: [null, -20.3, null, null],
		lo: [null, -30, null, null],
		mid: [null, -25, null, null],
		hi: [null, null, null, null],
	});
});

test("B7 When nothing plays and nothing is heard (silent or not live), then "
	+ "lane_empty is on with its listening line; it is off while Playing or "
	+ "while sound above -70 dB comes in",
() =>
{
	const live = {
		track: "live", heard: "off", tap: "track", sink: "", desc: "",
	};
	const base = {
		playing: false, level: -120, stream: live,
		sources: { mode: "all" as const, apps: [] }, tap: "track",
	};

	assert.deepEqual(lane_empty(base), {
		on: true, sub: "listening to: what plays before Easy Effects",
	});
	assert.equal(lane_empty({ ...base, level: null }).on, true);
	assert.equal(lane_empty({ ...base, level: -70 }).on, true);
	const connecting = { ...live, track: "connecting…" };

	assert.equal(lane_empty({ ...base, stream: connecting }).on, true);
	assert.equal(lane_empty({ ...base, playing: true }).on, false);
	assert.equal(lane_empty({ ...base, level: -60 }).on, false);
	assert.equal(lane_empty({ ...base, level: NaN }).on, true);
	assert.equal(lane_empty({ ...base, tap: "heard" }).sub,
		"listening to: what you hear");
	assert.equal(lane_empty({
		...base, stream: { ...live, desc: "Easy Effects Sink" },
	}).sub, "listening to: what plays before Easy Effects · Easy Effects Sink");
	assert.equal(lane_empty({
		...base, sources: { mode: "only", apps: ["spotify"] },
	}).sub, "listening to: the apps you picked (f to change)");
});

/* the status input of a live, heard track that plays Spotify alone */
function status_input(over: Partial<t_status_input> = {}): t_status_input
{
	return {
		stream: {
			track: "live", heard: "off", tap: "track", sink: "x", desc: "",
		},
		chain: {
			sink: { name: "alsa_output" }, apps: [],
		} as unknown as t_chain,
		now: { player: "spotify", status: "Playing" },
		sources: { mode: "all", apps: [] },
		heard: true,
		...over,
	};
}

test("B8 lane_status: a capture that retries says so in red; no output "
	+ "device says so in red; sound with no player says all audio is shown; "
	+ "a picked app that is silent while Playing says so; else nothing", () =>
{
	const retry = lane_status(status_input({
		stream: { track: "reconnecting", heard: "off", tap: "", sink: "",
			desc: "" },
	}));
	assert.deepEqual(retry, {
		text: "no audio: capture stopped, retrying…", level: "bad",
	});
	const device = lane_status(status_input({
		chain: { sink: { name: "" }, apps: [] } as unknown as t_chain,
	}));
	assert.deepEqual(device, { text: "no audio device", level: "bad" });
	const player = lane_status(status_input({ now: {} }));
	assert.deepEqual(player, {
		text: "player not found: showing all audio", level: "info",
	});
	const picked = lane_status(status_input({
		sources: { mode: "only", apps: ["firefox"] },
		chain: { sink: { name: "s" }, apps: [{
			app: "Spotify", node: "spotify", corked: false, volumeDb: null,
		}] } as unknown as t_chain,
	}));
	assert.deepEqual(picked, {
		text: "picked app not playing: nothing measured", level: "info",
	});
	assert.deepEqual(lane_status(status_input()), { text: "", level: "" });
	assert.deepEqual(lane_status(status_input({ heard: false, now: {} })),
		{ text: "", level: "" });
});

test("B9 lane_text puts the update note first on the right, a part of its "
	+ "own, and returns the status line", () =>
{
	const stream: t_stream_state = {
		track: "live", heard: "off", tap: "track", sink: "", desc: "",
	};
	const player = {
		...fake_player(),
		now: () => ({ title: "", player: "spotify", status: "Playing" }),
		sources: () => ({ mode: "all" as const, apps: [] }),
		chain: () => null,
	};
	const view = { ...fake_view(), nerd_level: () => 0 as const };
	const note = `<a class="upd" href="x" target="_blank">update v1.2.0</a>`;
	const text = lane_text({
		stats: null, tempo: null, stream, player, view, update_html: note,
	});

	assert.equal(text.right_html, `<span>${note}</span><span>pre-EE</span>`);
	assert.deepEqual(text.status, { text: "", level: "" });
	const quiet = lane_text({
		stats: null, tempo: null, stream, player, view, update_html: "",
	});
	assert.ok(!quiet.right_html.includes("update"));
});
