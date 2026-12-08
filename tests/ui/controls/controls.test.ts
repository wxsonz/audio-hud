// Tests of ui/controls, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/controls/index.ts";
import type { t_stats } from "../../../shared/index.ts";
import { OLD_HELP } from "./controls_help_old.ts";
import
{
	event_on, fake_el, fake_win, fake_world,
} from "./controls_fakes.ts";
import type { t_fake_world } from "./controls_fakes.ts";

/* a world with the controls created and installed on a fake window */
function make()
{
	const w = fake_world();
	const controls = folder.controls_create(w.deps);
	const win = fake_win();

	controls.install(win.win);
	return { w, controls, win };
}

/* the calls since `from` of the shared log */
function since(w: t_fake_world, from: number): string[]
{
	return w.log.slice(from);
}

/* press `k` and return what the owners were asked, in order */
function press(
	w: t_fake_world, controls: folder.t_controls, k: string): string[]
{
	const from = w.log.length;

	controls.key(k);
	return since(w, from);
}

test("B1 Keys: n next nerd level; h l move focus; H L mo"
	+ "ve the focused module; j k depth; s swap picker; + = add "
	+ "picker; x remove; < > width x1.2; o nerd-only; R reset layout; "
	+ "1..4 switch layout", () =>
{
	const { w, controls } = make();

	/* n: next level, the worker hears, the curve goes at level 0 */
	assert.deepEqual(press(w, controls, "n"), [
		'post {"t":"heard","on":true}', "apply_view",
	]);
	assert.equal(w.view.nerd_level(), 1);
	press(w, controls, "n");
	assert.deepEqual(press(w, controls, "n"), [
		'post {"t":"heard","on":false}', "clear_ee", "apply_view",
	]);
	assert.equal(w.view.nerd_level(), 0);
	assert.equal(w.stored.get("nerd"), "0");
	/* h and l: from no focus, l is the first and h the last; both wrap */
	controls.key("l");
	assert.equal(w.view.focus(), 0);
	controls.key("h");
	assert.equal(w.view.focus(), 4);
	controls.key("l");
	assert.equal(w.view.focus(), 0);
	w.view.set_focus(-1);
	controls.key("h");
	assert.equal(w.view.focus(), 4);
	/* H and L ask the layout to move the focused module */
	w.view.set_focus(2);
	assert.deepEqual(press(w, controls, "L"), [
		"layout.move_focused 2 1", "apply_view",
	]);
	assert.equal(w.view.focus(), 3);
	assert.deepEqual(press(w, controls, "H"), [
		"layout.move_focused 3 -1", "apply_view",
	]);
	/* j and k: depth of the focused module, within 0..2; flat ones stay 0 */
	w.view.set_focus(2);
	controls.key("j");
	controls.key("j");
	controls.key("j");
	assert.equal(w.view.depth("loud"), 2);
	controls.key("k");
	assert.equal(w.view.depth("loud"), 1);
	w.view.set_focus(1);
	controls.key("j");
	assert.equal(w.view.depth("radar"), 0);
	/* 1..4 switch layout with no focus and say which */
	w.view.set_focus(3);
	const sw = press(w, controls, "2");

	assert.deepEqual(sw, [
		"layout.switch_to 1", "apply_view", "tip layout 2: theory @500,40",
	]);
	assert.equal(w.view.focus(), -1);
});

test("B1 keys s + = x < > o v g R act on the focused slot", () =>
{
	const { w, controls } = make();

	/* s and + open a picker at the focused slot (0 and the last with none) */
	w.view.set_focus(2);
	controls.key("s");
	assert.ok(w.dom.picker.classes.has("on"));
	assert.match(w.dom.picker.html(), /swap visualizer/);
	controls.key("Escape");
	assert.ok(!w.dom.picker.classes.has("on"));
	w.view.set_focus(2);
	controls.key("+");
	assert.match(w.dom.picker.html(), /add visualizer/);
	controls.key("Escape");
	w.view.set_focus(-1);
	controls.key("=");
	assert.match(w.dom.picker.html(), /add visualizer/);
	controls.key("Escape");
	/* x: remove, then the focus is kept inside the shown modules */
	w.view.set_focus(4);
	assert.deepEqual(press(w, controls, "x"), [
		"layout.remove_at 4", "apply_view",
	]);
	assert.equal(w.view.focus(), 3);
	w.view.set_focus(-1);
	assert.deepEqual(press(w, controls, "x"), []);
	/* < and >: width by 1.2 and by 1/1.2 */
	w.view.set_focus(2);
	assert.deepEqual(press(w, controls, ">"), [
		"layout.scale_width 2 1.2000", "apply_view",
	]);
	assert.deepEqual(press(w, controls, "<"), [
		"layout.scale_width 2 0.8333", "apply_view",
	]);
	/* o: nerd-only; outside nerd mode the focus is dropped */
	assert.deepEqual(press(w, controls, "o"), [
		"layout.toggle_nerd_only 2", "apply_view",
	]);
	assert.equal(w.view.focus(), -1);
	/* v: the direction steps auto, side by side, top to bottom, auto */
	assert.deepEqual(press(w, controls, "v"), [
		"layout.cycle_stack", "apply_view",
	]);
	assert.equal(w.lay.stack.v, "side");
	press(w, controls, "v");
	assert.equal(w.lay.stack.v, "vertical");
	press(w, controls, "v");
	assert.equal(w.lay.stack.v, "auto");
	/* g: the lines step */
	assert.deepEqual(press(w, controls, "g"), [
		"layout.cycle_lines", "apply_view",
	]);
	assert.equal(w.lay.lines.v, 2);
	/* R: reset the layout with no focus */
	w.view.set_focus(1);
	assert.deepEqual(press(w, controls, "R"), [
		"layout.reset_current", "apply_view",
	]);
	assert.equal(w.view.focus(), -1);
});

test("B1 keys a f p t [ ] , . r c space ? Escape act as doKey did", async () =>
{
	const { w, controls } = make();

	/* a: toggles the tap; an app source refuses with a tip */
	assert.deepEqual(press(w, controls, "a"), ["nowplaying.set_tap heard"]);
	w.player.tap = "heard";
	assert.deepEqual(press(w, controls, "a"), ["nowplaying.set_tap track"]);
	w.player.sources = { mode: "only", apps: ["firefox"] };
	assert.deepEqual(press(w, controls, "a"), [
		"tip an app source is always before Easy Effects"
		+ " · f to change sources @500,40",
	]);
	/* p t [ ]: palette, tilt and gain redraw the spectrogram */
	assert.deepEqual(press(w, controls, "p"), [
		"next_palette", "redraw_spectrogram",
	]);
	assert.deepEqual(press(w, controls, "t"), ["redraw_spectrogram"]);
	assert.equal(w.view.tilt(), false);
	assert.equal(w.stored.get("tilt"), "0");
	controls.key("]");
	controls.key("]");
	controls.key("[");
	assert.equal(w.view.spec_gain_db(), 6);
	assert.equal(w.stored.get("gain"), "6");
	/* , and . move the beat offset by 5 ms and tell the feed */
	assert.deepEqual(press(w, controls, "."), ["set_offset_ms 5"]);
	assert.deepEqual(press(w, controls, ","), ["set_offset_ms 0"]);
	controls.key(",");
	assert.equal(w.view.offset_ms(), -5);
	/* r: the worker and the means are reset */
	assert.deepEqual(press(w, controls, "r"), [
		'post {"t":"reset"}', "reset_means",
	]);
	/* space: pause, and the browser default is prevented */
	assert.equal(controls.key(" "), true);
	assert.equal(w.view.paused(), true);
	assert.ok(w.log.includes('post {"t":"pause","on":true}'));
	controls.key(" ");
	assert.equal(w.view.paused(), false);
	/* ? shows and hides the help; Escape goes back to glance */
	controls.key("?");
	assert.ok(w.dom.help.classes.has("on"));
	w.view.set_depth("loud", 2);
	w.view.set_focus(2);
	controls.key("Escape");
	assert.ok(!w.dom.help.classes.has("on"));
	assert.equal(w.view.depth("loud"), 0);
	assert.equal(w.view.focus(), -1);
	/* c: copies the card when there are stats, nothing before */
	assert.deepEqual(press(w, controls, "c"), []);
	w.stats.v = { I: -14, side: 0.5 } as unknown as t_stats;
	controls.key("c");
	await Promise.resolve();
	assert.match(w.copied.text, /^Song — Band \| I -14\.0 LUFS \(heard\)/);
	assert.ok(w.log.includes("tip copied track card @500,40"));
	/* f: opens the source picker and lets the browser go on */
	assert.equal(controls.key("f"), false);
	assert.match(w.dom.picker.html(), /sources/);
});

test("B1 n clamps the focus to the shown modules and posts heard", () =>
{
	const { w, controls } = make();

	w.view.set_focus(4);
	w.lay.shown.length = 2;
	controls.key("n");
	assert.equal(w.view.focus(), 1);
	assert.ok(w.log.includes('post {"t":"heard","on":true}'));
});

test("B1 j on the spectrogram jumps from glance to wide, k back", () =>
{
	const { w, controls } = make();

	w.view.set_focus(0);
	controls.key("j");
	assert.equal(w.view.depth("spec"), 2);
	controls.key("k");
	assert.equal(w.view.depth("spec"), 0);
	/* the view itself allows 1: only the keys skip it */
	w.view.set_depth("spec", 1);
	controls.key("j");
	assert.equal(w.view.depth("spec"), 2);
	w.view.set_depth("spec", 1);
	controls.key("k");
	assert.equal(w.view.depth("spec"), 0);
});

test("B2 When a picker is open, then h j k l, arrows, En"
	+ "ter, space, x and Escape drive it (3 columns) and no other key "
	+ "acts; Enter chooses, Escape closes", () =>
{
	const { w, controls } = make();

	/* 1. the module picker: the first cell is the focused slot's module */
	w.view.set_focus(2);
	controls.key("s");
	assert.match(w.dom.picker.html(), /data-i="2" class="sel used"/);
	assert.equal(controls.key("l"), true);
	assert.match(w.dom.picker.html(), /data-i="3" class="sel used"/);
	controls.key("j");
	assert.match(w.dom.picker.html(), /data-i="6" class="sel"/);
	controls.key("ArrowUp");
	controls.key("ArrowLeft");
	assert.match(w.dom.picker.html(), /data-i="2" class="sel used"/);
	/* 2. no other key acts while it is open */
	const from = w.log.length;

	controls.key("n");
	controls.key("R");
	controls.key("a");
	assert.deepEqual(since(w, from).filter((c) => !c.startsWith("tip")), []);
	assert.equal(w.view.nerd_level(), 0);
	/* 3. Enter chooses and closes; the focus follows the chosen module */
	controls.key("ArrowDown");
	controls.key("Enter");
	assert.ok(w.log.includes("layout.choose swap 2 tone"));
	assert.ok(!w.dom.picker.classes.has("on"));
	/* 4. add: the first cell is the first module that is not shown */
	w.view.set_focus(-1);
	controls.key("+");
	assert.match(w.dom.picker.html(), /data-i="4" class="sel"/);
	controls.key("Escape");
	assert.ok(!w.dom.picker.classes.has("on"));
	/* 5. the source picker: enter listens, x leaves out, esc closes */
	w.player.apps = [{ app: "Firefox", corked: false }];
	controls.key("f");
	assert.match(w.dom.picker.html(), /all apps/);
	assert.match(w.dom.picker.html(), /· Firefox/);
	controls.key("l");
	controls.key("Enter");
	assert.ok(w.log.includes(
		'nowplaying.set_sources {"mode":"only","apps":["firefox"]}'));
	assert.ok(w.log.includes("layout.save"));
	assert.match(w.dom.picker.html(), /● Firefox/);
	controls.key("x");
	assert.ok(w.log.includes(
		'nowplaying.set_sources {"mode":"except","apps":["firefox"]}'));
	assert.match(w.dom.picker.html(), /✕ Firefox/);
	controls.key("x");
	assert.ok(w.log.includes(
		'nowplaying.set_sources {"mode":"all","apps":[]}'));
	controls.key("Escape");
	assert.ok(!w.dom.picker.classes.has("on"));
});

test("B3 When a key is pressed with Ctrl, Alt or Meta, t"
	+ "hen nothing happens", () =>
{
	const { w, win } = make();
	const prevented: string[] = [];
	const press_with = (flags: object, key: string) =>
		win.fire("keydown", {
			key, ctrlKey: false, altKey: false, metaKey: false, ...flags,
			preventDefault: () => prevented.push(key),
		});

	press_with({ ctrlKey: true }, "n");
	press_with({ altKey: true }, "n");
	press_with({ metaKey: true }, " ");
	assert.deepEqual(w.log, []);
	assert.equal(w.view.nerd_level(), 0);
	assert.deepEqual(prevented, []);
	/* a plain key acts, and only space is prevented */
	press_with({}, "n");
	assert.equal(w.view.nerd_level(), 1);
	press_with({}, " ");
	assert.deepEqual(prevented, [" "]);
});

test("B4 The right-click menu lists view, layout, the mo"
	+ "dule's own actions (with its key beside each item) and audio; "
	+ "each item runs the same key action; it closes on any outside "
	+ "click; vertical, the module items say up / down, taller / shorter",
() =>
{
	const { w, controls, win } = make();
	const module_el = { dataset: { m: "loud" } };
	const open = (found: unknown) =>
		win.fire("contextmenu", event_on(found, { clientX: 30, clientY: 20 }));

	/* 1. over a module: four columns, each item with its key */
	open(module_el);
	const html = w.dom.ctx.html();

	assert.ok(w.dom.ctx.classes.has("on"));
	for (const title of ["view", "layout", "T-loud", "audio"])
		assert.match(html, new RegExp(`<div class="hd">${title}</div>`));
	assert.match(html, /● visuals<i>n<\/i>/);
	assert.match(html, /○ numbers<i>n<\/i>/);
	assert.match(html, /● mix<i>1<\/i>/);
	assert.match(html, /○ everything<i>4<\/i>/);
	assert.match(html, /swap for…<i>s<\/i>/);
	assert.match(html, /wider<i>&#62;<\/i>/);
	assert.match(html, /○ glance|● glance/);
	assert.match(html, /remove<i>x<\/i>/);
	assert.match(html, /palette: theme<i>p<\/i>/);
	assert.match(html, /gain \+0 dB · \+6<i>\]<\/i>/);
	assert.match(html, /pause<i>space<\/i>/);
	assert.equal(w.dom.ctx.el.style.left, "30px");
	/* 2. the radar has no width items; outside a module there is no column */
	open({ dataset: { m: "radar" } });
	assert.doesNotMatch(w.dom.ctx.html(), /wider/);
	open(null);
	assert.doesNotMatch(w.dom.ctx.html(), /swap for/);
	/* 3. an item runs its key: "numbers" goes to level 1 through n */
	const item = (label: string) =>
	{
		const m = new RegExp(`data-c="(\\d+)">(?:[●○] )?${label}(?:<i>|</div>)`)
			.exec(w.dom.ctx.html());

		assert.ok(m, label);
		return m[1];
	};
	const click = (label: string) =>
		w.dom.ctx.fire("mousedown", event_on(
			{ dataset: { c: item(label) } }));

	click("numbers");
	assert.equal(w.view.nerd_level(), 1);
	assert.ok(!w.dom.ctx.classes.has("on"));
	open(null);
	click("reset this layout");
	assert.ok(w.log.includes("layout.reset_current"));
	open(null);
	click("theory");
	assert.ok(w.log.includes("layout.switch_to 1"));
	/* 4. a module item focuses the module first, then runs its key */
	open(module_el);
	click("move right");
	assert.ok(w.log.includes("layout.move_focused 2 1"));
	open(module_el);
	click("wide");
	assert.equal(w.view.depth("loud"), 2);
	/* the stack item runs v; vertical, the module items say up / taller */
	open(null);
	assert.match(w.dom.ctx.html(),
		/stack: auto \(side by side\)<i>v<\/i>/);
	assert.match(w.dom.ctx.html(), /rows: 1<i>g<\/i>/);
	click("rows: 1");
	assert.ok(w.log.includes("layout.cycle_lines"));
	controls.key("v");
	open(null);
	click("stack: side by side");
	assert.equal(w.lay.stack.v, "vertical");
	open(module_el);
	const vert = w.dom.ctx.html();

	assert.match(vert, /stack: top to bottom<i>v<\/i>/);
	assert.match(vert, /columns: 2<i>g<\/i>/);
	assert.match(vert, /move up<i>H<\/i>/);
	assert.match(vert, /move down<i>L<\/i>/);
	assert.match(vert, /taller<i>&#62;<\/i>/);
	assert.match(vert, /shorter<i>&#60;<\/i>/);
	assert.doesNotMatch(vert, /wider|move right/);
	/* 5. an outside click closes it; a key closes it too, Escape only that */
	open(null);
	win.fire("mousedown", event_on(null, { target: {} }));
	assert.ok(!w.dom.ctx.classes.has("on"));
	open(null);
	assert.equal(controls.key("Escape"), true);
	assert.ok(!w.dom.ctx.classes.has("on"));
});

test("B5 controls_track_card gives Title — Artist | I …"
	+ " LUFS (tap, vol comp …) | TP … | LRA … | PLR … | PSR … | DR … "
	+ "| … BPM | key (camelot) | … Hz centroid | side …% exactly as the "
	+ "old card", () =>
{
	const stats = {
		I: -14.2, TPmax: -0.8, LRA: 6.3, PLR: 13.4, DR: 9.6, bpm: 128,
		key: "A minor", camelot: "8A", centroid: 1830.4, side: 0.231,
	} as unknown as t_stats;
	const input = {
		title: "Song", artist: "Band", stats, tap: "track",
		gain_db: -2.5, psr_mean: 8.34,
	};

	assert.equal(folder.controls_track_card(input),
		"Song — Band | I -14.2 LUFS (track, vol comp -2.5 dB) | TP -0.8 dBTP"
		+ " | LRA 6.3 LU | PLR 13.4 | PSR 8.3 | DR 10 | 128 BPM"
		+ " | A minor (8A) | 1830 Hz centroid | side 23%");
	/* no compensation, nothing measured yet: dashes, as the old card */
	const empty = {
		I: -Infinity, TPmax: NaN, LRA: NaN, PLR: NaN, DR: NaN, bpm: NaN,
		key: "", camelot: "", centroid: NaN, side: NaN,
	} as unknown as t_stats;

	assert.equal(folder.controls_track_card({
		...input, stats: empty, gain_db: 0, psr_mean: NaN,
	}),
	"Song — Band | I – LUFS (track) | TP – dBTP | LRA – LU | PLR – | PSR –"
	+ " | DR – | – BPM | – (–) | – Hz centroid | side –%");
	/* the help text is the old one, with the menu hint on its last line and
		the v key after the layout keys */
	assert.equal(folder.controls_help_html(), OLD_HELP.replace(
		"hover anything for its value and what it means",
		"hover anything for its value and what it means"
		+ " · right-click for every control").replace(
		"R      reset this layout",
		"v      stack: auto (window shape) → side → top to bottom\n"
		+ "g      lines 1–4: rows (columns when top to bottom)\n"
		+ "R      reset this layout"));
});

test("B6 Dragging a module over another shows a drop mar"
	+ "k on its left or right half (top or bottom half when vertical); "
	+ "dropping calls layout.move_slot; double-click opens the swap picker",
() =>
{
	const { w } = make();
	const src = w.lay.els.loud;
	const dst = w.lay.els.tone;
	const over = (x: number) => ({
		clientX: x, preventDefault: () => undefined,
	});
	const data: string[] = [];

	dst.box.left = 100;
	dst.box.width = 200;
	/* 1. every module can be dragged */
	assert.equal((src.el as HTMLElement).draggable, true);
	/* 2. over a module with nothing dragged: no mark */
	dst.fire("dragover", over(110));
	assert.equal(dst.classes.size, 0);
	/* 3. start, then over its left half, then its right half */
	src.fire("dragstart", {
		dataTransfer: { setData: (_t: string, v: string) => data.push(v) },
	});
	assert.deepEqual(data, ["loud"]);
	assert.ok(src.classes.has("dragging"));
	dst.fire("dragover", over(150));
	assert.ok(dst.classes.has("drop-before"));
	dst.fire("dragover", over(250));
	assert.ok(dst.classes.has("drop-after"));
	assert.ok(!dst.classes.has("drop-before"));
	/* 4. over itself: no mark */
	src.fire("dragover", over(10));
	assert.equal(src.classes.has("drop-before"), false);
	/* 5. drop: move after, marks cleared, the focus follows the module */
	dst.fire("drop", over(250));
	assert.ok(w.log.includes("layout.move_slot loud tone true"));
	assert.equal(dst.classes.size, 0);
	assert.equal(w.view.focus(), 2);
	/* 6. the end clears the drag; a drop after it moves nothing */
	src.fire("dragend");
	assert.ok(!src.classes.has("dragging"));
	const from = w.log.length;

	dst.fire("drop", over(250));
	assert.deepEqual(since(w, from), []);
	/* 7. double-click opens the swap picker on that slot */
	w.lay.els.rhythm.fire("dblclick");
	assert.match(w.dom.picker.html(), /swap visualizer/);
	assert.equal(w.view.focus(), 3);
	assert.match(w.dom.picker.html(), /data-i="3" class="sel used"/);
	/* 8. a click in the picker chooses; one outside closes it */
	w.dom.picker.fire("mousedown", event_on({ dataset: { i: "5" } }));
	assert.ok(w.log.includes("layout.choose swap 3 tone"));
	w.lay.els.rhythm.fire("dblclick");
	assert.ok(w.dom.picker.classes.has("on"));
	/* 9. vertical: the top half is before, the bottom half after, whatever
		the x */
	const down = (x: number, y: number) => ({
		clientX: x, clientY: y, preventDefault: () => undefined,
	});

	w.lay.vertical.v = true;
	dst.box.top = 100;
	dst.box.height = 60;
	src.fire("dragstart", { dataTransfer: { setData: () => undefined } });
	dst.fire("dragover", down(290, 110));
	assert.ok(dst.classes.has("drop-before"));
	dst.fire("dragover", down(110, 150));
	assert.ok(dst.classes.has("drop-after"));
	dst.fire("drop", down(110, 150));
	assert.ok(w.log.includes("layout.move_slot loud tone true"));
});

test("B7 Every action goes through an owner's request fu"
	+ "nction; this folder holds no view state besides what is open", () =>
{
	const { w, controls } = make();
	const view_before = JSON.stringify([
		w.view.nerd_level(), w.view.paused(), w.view.tilt(), w.view.focus(),
		w.view.depth("spec"), w.view.spec_gain_db(), w.view.offset_ms(),
	]);

	/* 1. a key that only reads changes nothing anywhere */
	for (const k of ["q", "z", "Shift", "F5", "constructor"])
		assert.equal(controls.key(k), false);
	assert.equal(w.log.length, 0);
	assert.equal(w.dom.picker.classes.size, 0);
	/* 2. a fresh controls over the same owners starts with nothing open */
	const again = folder.controls_create(w.deps);

	assert.equal(again.key("Escape"), false);
	assert.equal(w.dom.picker.classes.size, 0);
	/* 3. the state is the owners': a second controls sees the same view */
	controls.key("n");
	again.key("t");
	assert.equal(w.view.nerd_level(), 1);
	assert.equal(w.view.tilt(), false);
	assert.notEqual(JSON.stringify([
		w.view.nerd_level(), w.view.paused(), w.view.tilt(), w.view.focus(),
		w.view.depth("spec"), w.view.spec_gain_db(), w.view.offset_ms(),
	]), view_before);
	/* 4. each request reached its owner (the log has the calls) */
	assert.ok(w.log.includes("apply_view"));
	assert.ok(w.log.includes("redraw_spectrogram"));
});

test("the help element is filled once at creation", () =>
{
	const w = fake_world();
	const el = fake_el();

	assert.equal(w.dom.help.html(), "");
	folder.controls_create(w.deps);
	assert.equal(w.dom.help.html(), folder.controls_help_html());
	assert.equal(el.html(), "");
});
