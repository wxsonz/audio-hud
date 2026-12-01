// Tests of ui/surface, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/surface/index.ts";
import { fake_canvas, fake_ctx, fake_theme } from "../../support/ui_fakes.ts";

/* a surface whose ratio the test sets through env.dpr */
function make_surface(dpr: number)
{
	const env = { dpr };
	const surface = folder.surface_create({
		device_pixel_ratio: () => env.dpr,
		theme: fake_theme(),
	});

	return { env, surface };
}

/* the first argument of each logged call of one name, e.g. "fillRect" */
function args_of(log: string[], name: string): string[]
{
	return log
		.filter((l) => l.startsWith(`${name}(`))
		.map((l) => l.slice(name.length + 1, -1));
}

test("B1 font(10) at ratio 2 is 20px JetBrainsMono Nerd Font Mono face", () =>
{
	const { surface } = make_surface(2);

	surface.update();
	assert.equal(
		surface.font(10),
		'20px "JetBrainsMono Nerd Font Mono", "JetBrainsMono NFM", '
		+ '"JetBrains Mono", ui-monospace, monospace');
});

test("B2 fit keeps a matching bitmap, else resizes it and reports true", () =>
{
	const { surface } = make_surface(2);

	surface.update();
	const same = fake_canvas(100, 50, []);

	same.width = 200;
	same.height = 100;
	assert.equal(surface.fit(same), false);
	assert.equal(same.width, 200);
	assert.equal(same.height, 100);

	const stale = fake_canvas(100, 50, []);

	stale.width = 10;
	stale.height = 10;
	assert.equal(surface.fit(stale), true);
	assert.equal(stale.width, 200);
	assert.equal(stale.height, 100);
});

test("B3 freq_x maps 20 Hz to 0 and 20 kHz to w; log_row the reverse", () =>
{
	const { surface } = make_surface(1);

	surface.update();
	assert.equal(surface.freq_x(20, 300), 0);
	assert.equal(surface.freq_x(20000, 300), 300);
	assert.equal(surface.log_row(20, 101), 100);
	assert.equal(surface.log_row(20000, 101), 0);
});

test("B4 tag draws a bg chip at 0.8 alpha, aligned at x", () =>
{
	const { surface } = make_surface(2);

	surface.update();
	/* 1. right-aligned: the chip ends at x; the text is 2 chars = 12 px wide */
	const log: string[] = [];

	surface.tag(fake_ctx(log), {
		txt: "ab", x: 50, y: 20, col: "#123456", align: "right",
	});
	assert.deepEqual(log, [
		"fillStyle = rgba(#000000,0.8)",
		"fillRect(34, 8, 20, 24)",
		"fillStyle = #123456",
		"textAlign = right",
		"textBaseline = middle",
		"fillText(ab, 50, 20)",
	]);
	/* 2. the chip's left edge for the other two alignments */
	const left: string[] = [];
	const centre: string[] = [];

	surface.tag(fake_ctx(left), {
		txt: "ab", x: 50, y: 20, col: "#123456", align: "left",
	});
	surface.tag(fake_ctx(centre), {
		txt: "ab", x: 50, y: 20, col: "#123456", align: "center",
	});
	assert.equal(args_of(left, "fillRect")[0].split(", ")[0], "46");
	assert.equal(args_of(centre, "fillRect")[0].split(", ")[0], "40");
});

test("B5 freq_ticks draws ticks and labels at 100, 1k, 10k only", () =>
{
	const { surface } = make_surface(1);

	surface.update();
	const log: string[] = [];

	surface.freq_ticks(fake_ctx(log), 300, 100);
	const labels = args_of(log, "fillText").map((a) => a.split(", ")[0]);
	const ticks = args_of(log, "fillRect");

	assert.deepEqual(labels, ["100", "1k", "10k"]);
	assert.equal(ticks.length, 3);
	const first_x = Math.round(surface.freq_x(100, 300));

	assert.equal(ticks[0].split(", ")[0], String(first_x));
});
