// ui/main.ts: start-up order, what each worker message does, the events and
// the idle rule, on a fake browser (tests/ui/main/main_harness.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import
{
	engine_create, engine_long_term_db, engine_push, engine_radar,
	engine_snapshot, engine_take_cols, engine_take_lanes, engine_take_odf,
} from "../../../dsp/engine/index.ts";
import type { t_from_worker } from "../../../shared/index.ts";
import { feed, sine } from "../../support/signals.ts";
import type { t_fake } from "../page/fake_doc.ts";
import { harness_create } from "./main_harness.ts";
import type { t_harness } from "./main_harness.ts";

/* what the worker would post after 3 s of a loud sine, as messages */
function worker_messages(): t_from_worker[]
{
	const e = engine_create({ spectral: true });
	const out: t_from_worker[] = [];

	/* 1. 3 s of sound through the engine */
	feed((pcm) => engine_push(e, pcm), sine(440, -14, 3));
	const cols = engine_take_cols(e);
	const odf = engine_take_odf(e);

	/* 2. what the worker posts after it, in its order */
	if (cols)
		out.push({ t: "cols", ...cols });
	out.push({ t: "radar", ...engine_radar(e) });
	if (odf)
		out.push({ t: "odf", v: odf });
	out.push({ t: "lane", v: engine_take_lanes(e) });
	out.push({
		t: "stats", s: engine_snapshot(e), lt: engine_long_term_db(e),
		x: { load: 0.1, dspMs: 1, heard: null },
	});
	return out;
}

const NOW_A = {
	status: "Playing", trackid: "a", title: "A", artist: "X", length: 200,
	position: 10,
};

async function started(over: Parameters<typeof harness_create>[0] = {}):
	Promise<t_harness>
{
	const h = await harness_create(over);

	await h.main.ready;
	return h;
}

test("start-up: the layout file is read before the capture starts and the "
	+ "events open after it", async () =>
{
	const h = await started();
	const at = (line: string): number => h.order.indexOf(line);

	assert.ok(at("fetch GET /layout") >= 0);
	assert.ok(at("fetch GET /layout") < at("post start"));
	assert.ok(at("post start") < at("listen now"));
	assert.ok(at("listen now") < at("fetch GET /library"));
	assert.ok(at("fetch GET /theme") >= 0);
	/* the saved smoothing and alignment go first, before any sound reaches
	 * the engine */
	assert.deepEqual(h.posts.map((m) => m.t),
		["smooth", "align", "reset", "start", "gain"]);
	assert.deepEqual(h.posts[0], { t: "smooth", name: "fast" });
	assert.deepEqual(h.posts[1], { t: "align", on: false });
	assert.deepEqual(h.posts[3], { t: "start", q: "tap=track" });
	assert.ok(h.pending_frames() > 0, "mark_all asked for the first frame");
});

test("start-up: the sources of the layout file choose the capture", async () =>
{
	const sources = { mode: "only", apps: ["spotify"] };
	const h = await started({ layout: { cur: 0, layouts: [], sources } });
	const starts = h.posts.filter((m) => m.t === "start");

	assert.deepEqual(starts, [{ t: "start", q: "tap=apps&only=spotify" }]);
});

test("?only=: the window listens to its own apps whatever the layout file "
	+ "says, and saves the file's sources as they were", async () =>
{
	const sources = { mode: "except", apps: ["mpv"] };
	const h = await started({
		search: "?embed=1&only=spotify",
		layout: { cur: 0, layouts: [], sources },
	});

	assert.deepEqual(h.posts.filter((m) => m.t === "start"),
		[{ t: "start", q: "tap=apps&only=spotify" }]);
	h.fire("keydown", { key: "v", preventDefault: () => undefined });
	h.drain();
	assert.deepEqual(
		(h.bodies["PUT /layout"] as { sources: unknown }).sources, sources);
});

test("start-up: the launcher's ?tap= wins and nerd mode opens the heard "
	+ "stream", async () =>
{
	const h = await started({ search: "?tap=heard", storage: { nerd: "1" } });

	assert.deepEqual(h.posts[0], { t: "heard", on: true });
	assert.ok(h.posts.some((m) => m.t === "start" && m.q === "tap=heard"));
});

test("worker messages go to the feed: stats write the numbers and the "
	+ "tiles draw in a frame", async () =>
{
	const h = await started();

	h.drain();
	for (const msg of worker_messages())
		h.say(msg);
	assert.ok(h.wakes() > 0, "the stats marked the canvases");
	const loud = h.by_id("t-loud") as t_fake;

	assert.match(h.query(loud, ".nums")?.innerHTML ?? "", /<i>LRA<\/i>/);
	assert.match(h.by_id("lTitle")?.textContent ?? "", /audio-hud/);
	assert.match(h.by_id("lNums")?.innerHTML ?? "", /<i>TP<\/i>/);
	h.drain();
	assert.ok(h.draws.spec.some((c) => c.startsWith("drawImage")),
		"the spectrogram painted its new columns");
});

test("the spectrogram holds its picture on silence: a first_hop jump adds "
	+ "no gap", async () =>
{
	const h = await started();
	const cols = (first_hop: number): t_from_worker => ({
		t: "cols", n: 2, first_hop,
		db: new Float32Array(2 * 540).fill(-30),
		dx: new Int8Array(2 * 540), dy: new Int8Array(2 * 540),
	});

	h.drain();
	h.say(cols(0));
	h.drain();
	h.draws.spec.length = 0;
	h.say(cols(5000));
	h.drain();
	const shift = "drawImage([object Object], -2, 0)";

	assert.ok(h.draws.spec.includes(shift),
		`only the 2 new columns scroll in: ${h.draws.spec.join(" | ")}`);
});

test("the idle rule: with no message and no input no frame is requested",
	async () =>
{
	/* the first-run tip has been seen: its one-shot timer is not armed */
	const h = await started({ storage: { hint: "1" } });
	const first = h.drain();

	assert.ok(first > 0 && first < 20, `the start-up frames stop (${first})`);
	assert.equal(h.pending_frames(), 0);
	assert.equal(h.timers(), 0);
	assert.equal(h.schedule_timers(), 0, "idle: no timer is armed");
	h.resize();
	assert.equal(h.pending_frames(), 1, "resizes coalesce into one frame");
	h.resize();
	assert.equal(h.pending_frames(), 1);
	assert.ok(h.drain() < 20);
	assert.equal(h.pending_frames(), 0);
});

test("after a stats message the frames stop again once the display "
	+ "settled", async () =>
{
	const h = await started();

	h.drain();
	for (const msg of worker_messages())
		h.say(msg);
	const n = h.drain(600);

	assert.ok(n > 1 && n < 600, `glides ran and stopped (${n} frames)`);
	assert.equal(h.pending_frames(), 0);
});

test("any input marks every canvas and asks for a frame", async () =>
{
	const h = await started();

	h.drain();
	assert.equal(h.pending_frames(), 0);
	h.fire("pointermove");
	assert.equal(h.wakes(), 1, "a frame, or one timer until it is due");
});

test("KWin says off screen: no frames until the pointer comes back",
	async () =>
{
	const h = await started();

	h.drain();
	h.event("vis", { on: false });
	h.event("now", NOW_A);
	assert.equal(h.pending_frames(), 0, "off screen: nothing is requested");
	h.fire("pointermove");
	assert.ok(h.wakes() > 0, "the pointer means it is seen");
});

test("a theme event fetches /theme and gives its text to theme.resolve",
	async () =>
{
	const text = JSON.stringify({ app: { bg: "#123456" } });
	const h = await started({ theme: text });

	h.drain();
	h.order.length = 0;
	h.theme_vars.length = 0;
	h.event("theme", {});
	await new Promise((done) => setImmediate(done));
	assert.deepEqual(h.order, ["fetch GET /theme"]);
	assert.ok(h.theme_vars.includes("--bg=#123456"), h.theme_vars.join(" "));
	assert.ok(h.wakes() > 0, "a new theme repaints everything");
});

test("a track change: the finished track is logged with its lane, the "
	+ "worker resets, then the lane is cleared", async () =>
{
	/* 1. track a plays for 31 s of sound and fills some lane bins */
	const h = await started();
	const msgs = worker_messages();
	const stats = msgs.filter((m) => m.t === "stats");
	const lane = msgs.filter((m) => m.t === "lane");

	h.event("now", { ...NOW_A, at: h.wall.now });
	h.say(lane[0]);
	for (let i = 0; i < 320; i++)
		h.say(stats[0]);
	h.order.length = 0;
	h.posts.length = 0;
	/* 2. track b starts */
	h.event("now", { ...NOW_A, trackid: "b", title: "B", position: 0 });
	await new Promise((done) => setImmediate(done));
	const log = h.bodies["POST /log"] as { lane: { m: (number | null)[] } };

	assert.deepEqual(h.posts.map((m) => m.t), ["reset"]);
	assert.ok(log.lane.m.some((v) => v !== null),
		"playlog read the lane of a before it was cleared");
	const at = (line: string): number => h.order.indexOf(line);

	assert.ok(at("post reset") < at("fetch POST /log"));
	assert.ok(h.order.includes("fetch GET /track"));
});

test("a key reaches the owners: n turns the nerd view on and opens the "
	+ "heard stream", async () =>
{
	const h = await started();

	h.posts.length = 0;
	h.fire("keydown", { key: "n", preventDefault: () => undefined });
	assert.deepEqual(h.posts, [{ t: "heard", on: true }]);
	assert.ok(h.app.classes.includes("nerd"));
});

test("B7 the empty line is on while nothing plays and off once a track "
	+ "plays (lane_empty, the page's class; no timer, no redraw)",
async () =>
{
	const h = await started({ storage: { hint: "1" } });

	assert.equal(h.by_id("empty")?.classList.contains("on"), true);
	assert.match(h.by_id("emptySub")?.textContent ?? "", /^listening to: /);
	h.event("now", {
		player: "org.mpris.MediaPlayer2.spotify", status: "Playing",
		trackid: "t1", title: "T", artist: "A", length: 100, position: 0, at: 1,
	});
	h.flush_later();
	assert.equal(h.by_id("empty")?.classList.contains("on"), false);
});

test("places: a window in ?place=desk2 reads and saves desk2's layout and "
	+ "look, and takes desk2's settings from the look event", async () =>
{
	/* 1. desk2's layout file is asked for */
	const h = await started({ search: "?embed=1&place=desk2", storage: {} });

	assert.ok(h.urls.includes("GET /layout?place=desk2"));
	/* 2. main's look is not this window's; desk2's is */
	h.event("look", { main: { tilt: "1" }, desk2: { tilt: "0" } });
	h.fire("keydown", { key: "t", preventDefault: () => undefined });
	assert.ok(h.urls.includes("PUT /look?place=desk2"));
	assert.deepEqual(h.bodies["PUT /look"], { tilt: "1" });
	/* 3. a bad place name is main; plain paths, as before */
	const bad = await started({ search: "?place=../x" });

	assert.ok(bad.urls.includes("GET /layout"));
});

test("look: smoothing and alignment from another window reach the worker",
	async () =>
	{
		const h = await started({ storage: {} });

		h.event("look", { main: { smooth: "off", align: "on" } });
		assert.deepEqual(h.posts.slice(-2), [
			{ t: "smooth", name: "off" }, { t: "align", on: true },
		]);
	});

test("boot: the first boot id is this page's server; a new one reloads",
	async () =>
	{
		const h = await started();

		h.event("boot", { id: "a" });
		h.event("boot", { id: "a" });
		assert.ok(!h.order.includes("reload"));
		h.event("boot", { id: "b" });
		assert.ok(h.order.includes("reload"));
	});
