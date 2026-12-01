// Tests of ui/spectrogram, one per behaviour of its CONTRACT.md (PROOF-2).
// The canvas is a recorder: createImageData gives a real byte array, and
// every putImageData, drawImage and fillText is logged for the assertions.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
	spectrogram_create,
} from "../../../ui/spectrogram/index.ts";
import type {
	t_spectrogram, t_spectrogram_deps,
} from "../../../ui/spectrogram/index.ts";
import { FMIN, LOG_SPAN, ROWS } from "../../../shared/index.ts";
import type { t_cols } from "../../../shared/index.ts";
import type {
	t_theme_view, t_view_view,
} from "../../../shared/ui_context.ts";
import { theory_note_of } from "../../../dsp/theory/index.ts";
import {
	format_hz, format_num, format_signed,
} from "../../../ui/format/index.ts";
import { fake_canvas, fake_surface } from "../../support/ui_fakes.ts";

type t_img = { width: number; height: number; data: Uint8ClampedArray };
type t_log = {
	draws: string[];
	puts: { x: number; y: number; img: t_img }[];
	axis: string[];
};
type t_opts = {
	palette?: string;
	tilt?: boolean;
	gain?: number;
	paused?: boolean;
	axis_h?: number;
};
type t_rig = {
	spec: t_spectrogram;
	canvas: { width: number; height: number };
	log: t_log;
};

/* the palette as a ramp: lut red = the index, so a pixel reads its level */
function make_theme(palette: string): t_theme_view
{
	/* 1. roles, the LUT ramp and the direction colour */
	const roles: Record<string, string> = { bg: "#000000", fg: "#ffffff" };
	const lut = new Uint8ClampedArray(256 * 3);
	const dir = new Float64Array([200, 100, 50]);

	for (let i = 0; i < 256; i++)
		lut[i * 3] = i;

	/* 2. the view over them */
	return {
		roles: () => roles,
		ok: () => "#00ff00",
		warn: () => "#ffff00",
		bad: () => "#ff0000",
		rgba: (hex, alpha) => `rgba(${hex},${alpha})`,
		rgb: () => [7, 8, 9],
		dir_rgb: () => dir,
		freq_rgb: () => dir,
		band_colors: () => [],
		lut: () => lut,
		palette_name: () => palette,
	};
}

function make_view(opts: t_opts): t_view_view
{
	return {
		nerd_level: () => 0,
		depth: () => 0,
		paused: () => opts.paused ?? false,
		tilt: () => opts.tilt ?? true,
		spec_gain_db: () => opts.gain ?? 0,
		offset_ms: () => 0,
		fps: () => 0,
	};
}

/* the spectrogram over a recording canvas of w x h device px */
function make_rig(w: number, h: number, opts: t_opts = {}): t_rig
{
	/* 1. the recorder: a canvas whose size the test can change */
	const log: t_log = { draws: [], puts: [], axis: [] };
	const canvas = { width: w, height: h };
	const ctx = {
		createImageData: (cw: number, ch: number): t_img => ({
			width: cw,
			height: ch,
			data: new Uint8ClampedArray(cw * ch * 4),
		}),
		putImageData: (img: t_img, x: number, y: number) =>
		{
			log.puts.push({ x, y, img });
		},
		drawImage: (_src: unknown, x: number, y: number) =>
		{
			log.draws.push(`drawImage ${x} ${y}`);
		},
	};

	/* 2. the deps, then the folder over them */
	const deps: t_spectrogram_deps = {
		canvas: canvas as unknown as HTMLCanvasElement,
		axis_canvas: fake_canvas(50, opts.axis_h ?? 1000, log.axis),
		ctx: ctx as unknown as CanvasRenderingContext2D,
		surface: fake_surface(1),
		theme: make_theme(opts.palette ?? "theme"),
		view: make_view(opts),
	};
	/* 3. the page sizes the picture at once, as it does at start-up */
	const spec = spectrogram_create(deps);

	spec.resize();
	log.puts.length = 0;
	log.draws.length = 0;
	return { spec, canvas, log };
}

/* n columns; db_of(j, r) is the dB of row r in column j */
function make_cols(
	n: number, db_of: (j: number, r: number) => number): t_cols
{
	/* 1. the dB of every row of every column */
	const db = new Float32Array(n * ROWS);

	for (let j = 0; j < n; j++)
	{
		for (let r = 0; r < ROWS; r++)
			db[j * ROWS + r] = db_of(j, r);
	}
	/* 2. the batch, with no directions */
	return {
		n,
		first_hop: 0,
		db,
		dx: new Int8Array(n * ROWS),
		dy: new Int8Array(n * ROWS),
	};
}

/* the red level of the LUT entry a dB value lands on */
function level_index(v: number): number
{
	const t = Math.min(1, Math.max(0, (v + 90) / 84));

	return Math.floor(t * 255);
}

function pixel_at(img: t_img, x: number, y: number): number[]
{
	const o = (y * img.width + x) * 4;

	return [img.data[o], img.data[o + 1], img.data[o + 2]];
}

/* the tilt of a 1-px-high canvas, which covers every row in one pixel */
function one_px_tilt(): number
{
	const fc = FMIN * Math.exp(LOG_SPAN * 0.5);

	return -10 * Math.log10(fc / 1000);
}

test(
	"B1 When columns arrive, then draw shifts the canvas left by "
	+ "the pending count and paints only the new columns; when "
	+ "pending is at least the width, then it repaints the whole "
	+ "canvas"
	, () =>
{
	/* 1. two new columns on a 4 px canvas: shift by 2, paint 2 */
	const rig = make_rig(4, 1);

	rig.spec.add_columns(make_cols(2, () => -40));
	rig.spec.draw(0, 0);
	assert.deepEqual(rig.log.draws, ["drawImage -2 0"]);
	assert.equal(rig.log.puts.length, 1);
	assert.equal(rig.log.puts[0].x, 2);
	assert.equal(rig.log.puts[0].img.width, 2);
	assert.deepEqual(pixel_at(rig.log.puts[0].img, 0, 0),
		[level_index(-40), 0, 0]);

	/* 2. nothing pending: draw does nothing */
	rig.spec.draw(0, 0);
	assert.equal(rig.log.puts.length, 1);
	assert.equal(rig.log.draws.length, 1);

	/* 3. four new columns fill the 4 px width: repaint everything at 0 */
	rig.spec.add_columns(make_cols(4, () => -60));
	rig.spec.draw(0, 0);
	assert.equal(rig.log.draws.length, 1);
	assert.equal(rig.log.puts.length, 2);
	assert.equal(rig.log.puts[1].x, 0);
	assert.equal(rig.log.puts[1].img.width, 4);
});

test(
	"B2 A pixel's colour is the maximum dB of the rows it covers, "
	+ "plus tilt and gain, scaled over -90..-6 dB into the palette "
	+ "LUT"
	, () =>
{
	/* 1. the loudest row of the one pixel wins (-20 over -30) */
	const rig = make_rig(1, 1);

	rig.spec.add_columns(make_cols(1, (_j, r) =>
	{
		if (r === 500)
			return -30;
		if (r === 10)
			return -20;
		return -300;
	}));
	rig.spec.draw(0, 0);
	assert.deepEqual(pixel_at(rig.log.puts[0].img, 0, 0),
		[level_index(-20), 0, 0]);

	/* 2. the gain is added to the level before the scale */
	const gained = make_rig(1, 1, { gain: 6 });

	gained.spec.add_columns(make_cols(1, () => -30));
	gained.spec.draw(0, 0);
	assert.deepEqual(pixel_at(gained.log.puts[0].img, 0, 0),
		[level_index(-24), 0, 0]);

	/* 3. tilt off adds the per-Hz tilt of the row (one row: -10 log10 f/1k) */
	const flat = make_rig(1, 1, { tilt: false });

	flat.spec.add_columns(make_cols(1, () => -30));
	flat.spec.draw(0, 0);
	assert.deepEqual(pixel_at(flat.log.puts[0].img, 0, 0),
		[level_index(-30 + one_px_tilt()), 0, 0]);

	/* 4. the stereo palette fades the direction colour in with the level */
	const stereo = make_rig(1, 1, { palette: "stereo" });

	stereo.spec.add_columns(make_cols(1, () => -30));
	stereo.spec.draw(0, 0);
	const t = (-30 + 90) / 84;
	const g = t ** 1.4;
	const got = pixel_at(stereo.log.puts[0].img, 0, 0);
	const want = [7 + (200 - 7) * g, 8 + (100 - 8) * g, 9 + (50 - 9) * g];

	for (let i = 0; i < 3; i++)
		assert.ok(Math.abs(got[i] - want[i]) <= 1, `channel ${i}`);
});

test(
	"B3 When the canvas is resized, then the history survives: "
	+ "columns are re-read from the ring, newest at the right edge, "
	+ "and columns before the start read as background"
	, () =>
{
	/* 1. four columns of rising level, painted on a 4 px canvas */
	const levels = [-80, -60, -40, -20];
	const rig = make_rig(4, 1);

	rig.spec.add_columns(make_cols(4, (j) => levels[j]));

	/* 2. narrowed to 2 px: the two newest columns, repainted whole */
	rig.canvas.width = 2;
	rig.spec.resize();
	const narrow = rig.log.puts[rig.log.puts.length - 1];

	assert.equal(narrow.x, 0);
	assert.equal(narrow.img.width, 2);
	assert.deepEqual(pixel_at(narrow.img, 0, 0), [level_index(-40), 0, 0]);
	assert.deepEqual(pixel_at(narrow.img, 1, 0), [level_index(-20), 0, 0]);

	/* 3. widened to 6 px: two columns before the start read as background */
	rig.canvas.width = 6;
	rig.spec.resize();
	const wide = rig.log.puts[rig.log.puts.length - 1];

	assert.equal(wide.img.width, 6);
	assert.deepEqual(pixel_at(wide.img, 0, 0), [7, 8, 9]);
	assert.deepEqual(pixel_at(wide.img, 1, 0), [7, 8, 9]);
	assert.deepEqual(pixel_at(wide.img, 2, 0), [level_index(-80), 0, 0]);
	assert.deepEqual(pixel_at(wide.img, 5, 0), [level_index(-20), 0, 0]);
});

test(
	"B4 The axis draws lines at 50 100 200 500 1k 2k 5k 10k with "
	+ "chips, skipping labels closer than 12 px to the last one "
	+ "drawn"
	, () =>
{
	/* 1. a tall axis: every label is far enough from the last */
	const tall = make_rig(4, 1, { axis_h: 1000 });

	tall.spec.draw_axis();
	const labels = (log: string[]): string[] => log
		.filter((l) => l.startsWith("fillText("))
		.map((l) => l.slice("fillText(".length).split(",")[0]);

	assert.deepEqual(labels(tall.log.axis),
		["50", "100", "200", "500", "1k", "2k", "5k", "10k"]);

	/* 2. a short axis: 100 and 200 sit within 12 px of 50, 1k to 10k of 5k */
	const short = make_rig(4, 1, { axis_h: 40 });

	short.spec.draw_axis();
	assert.deepEqual(labels(short.log.axis), ["50", "500", "5k"]);
});

test(
	"B5 readout(x, y) gives Hz · note ±cents · dB (per 1/26 oct, "
	+ "pink-flat | per Hz) · s ago"
	, () =>
{
	/* 1. one column of -40 dB on a 200 px canvas: its newest pixel */
	const rig = make_rig(200, 1);

	rig.spec.add_columns(make_cols(1, () => -40));
	const f = FMIN * Math.exp(LOG_SPAN * 0.5);
	const [note, cents] = theory_note_of(f);
	const head = `${format_hz(f)}Hz · ${note} ${format_signed(cents, 0)}¢ · `;

	assert.equal(rig.spec.readout(199, 0),
		`${head}${format_num(-40)} dB (per 1/26 oct, pink-flat) · 0.0 s ago`);

	/* 2. 199 columns back is before the ring start: no level, "–" */
	const back = 199 * (512 / 48000);

	assert.equal(rig.spec.readout(0, 0),
		`${head}${format_num(-300)} dB (per 1/26 oct, pink-flat) · `
		+ `${back.toFixed(1)} s ago`);

	/* 3. per Hz: the tilt is added to the level and the label says so */
	const flat = make_rig(200, 1, { tilt: false });

	flat.spec.add_columns(make_cols(1, () => -40));
	assert.equal(flat.spec.readout(199, 0),
		`${head}${format_num(-40 + one_px_tilt())} dB (per Hz) · 0.0 s ago`);

	/* 4. outside the picture there is nothing to say */
	assert.equal(rig.spec.readout(200, 0), "");
	assert.equal(rig.spec.readout(-1, 0), "");
});

test(
	"B6 add_gap(n) followed by columns paints the gap as "
	+ "background"
	, () =>
{
	/* 1. two silent columns, then one loud one, on a 4 px stereo canvas */
	const rig = make_rig(4, 1, { palette: "stereo" });

	rig.spec.add_gap(2);
	rig.spec.add_columns(make_cols(1, () => -20));
	rig.spec.draw(0, 0);

	/* 2. the three new columns are painted at x 1..3: the gap is first */
	const img = rig.log.puts[0].img;

	assert.equal(rig.log.puts[0].x, 1);
	assert.equal(img.width, 3);
	assert.deepEqual(pixel_at(img, 0, 0), [7, 8, 9]);
	assert.deepEqual(pixel_at(img, 1, 0), [7, 8, 9]);
	assert.notDeepEqual(pixel_at(img, 2, 0), [7, 8, 9]);
});
