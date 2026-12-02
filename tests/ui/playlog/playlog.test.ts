// Tests of ui/playlog, one per behaviour of its CONTRACT.md (PROOF-2).
// The server is a fake: fetch_json and post_json record and answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BAL, LIBRARY_FIELDS } from "../../../shared/index.ts";
import type
{
	t_lane_json, t_now, t_stats,
} from "../../../shared/index.ts";
import { playlog_create, playlog_summary } from "../../../ui/playlog/index.ts";
import type { t_playlog_deps } from "../../../ui/playlog/index.ts";

const CTX = { tap: "track", gain_db: 1.5 };
const LANE: t_lane_json = { res: 1, m: [1], lo: [2], mid: [3], hi: [4] };

/* the log fields of a summary, beside LIBRARY_FIELDS */
const LOG_FIELDS = [
	"trackid", "title", "artist", "album", "length", "played_at", "listened",
	"I", "LRA", "TP", "SPK", "Mmax", "Smax", "PLR", "PSR", "DR", "crest",
	"bpm", "bpmConf", "swing", "onsetRate", "onsetPeak", "key", "camelot",
	"keyR", "tune", "centroid", "flatness", "slope", "cutoff", "side", "corr",
	"lowSide", "low", "tap", "volComp",
];

function make_stats(over: Record<string, unknown> = {}): t_stats
{
	const base = {
		heard: true, level: -20, I: -14, LRA: 5, TPmax: -1, SPKmax: -2,
		Mmax: -8, Smax: -9, PLR: 12, PSR: 7, DR: 9, crest: 11, bpm: 120,
		bpmConf: 0.9, swing: 50, onsetRate: 3, onsetPeak: 6, key: "C",
		camelot: "8B", keyScore: 0.8, tune: 2, centroid: 1500, flatness: 0.2,
		slope: -3, cutoff: 16000, side: 0.3, corr: 0.5, lowSide: 0.1,
		bal: [1, 3, 0, 0, 0, 0, 0, 0],
	};
	return { ...base, ...over } as unknown as t_stats;
}

type t_fake =
{
	deps: t_playlog_deps;
	posts: { url: string; body: unknown }[];
	fetches: string[];
	ghosts: t_lane_json[];
	library_calls: { n: number };
	answers: Record<string, unknown>;
	fail: { fetch: boolean; post: boolean };
};

function make_fake(): t_fake
{
	/* 1. the record of what the page asked */
	const fake: t_fake = {
		deps: undefined as unknown as t_playlog_deps,
		posts: [], fetches: [], ghosts: [], library_calls: { n: 0 },
		answers: {}, fail: { fetch: false, post: false },
	};
	/* 2. the answers */
	fake.deps = {
		fetch_json: async (url) =>
		{
			fake.fetches.push(url);
			if (fake.fail.fetch)
				throw new Error("no server");
			return fake.answers[url];
		},
		post_json: async (url, body) =>
		{
			fake.posts.push({ url, body });
			if (fake.fail.post)
				throw new Error("no server");
		},
		now_ms: () => 1000,
		on_ghost: (lane) => fake.ghosts.push(lane),
		lane_json: () => LANE,
		on_library: () =>
		{
			fake.library_calls.n++;
		},
	};
	return fake;
}

/* let the pending promises of the fake server settle */
function settle(): Promise<void>
{
	return new Promise((resolve) => setImmediate(resolve));
}

function listen(log: ReturnType<typeof playlog_create>, seconds: number): void
{
	for (let i = 0; i < seconds * 10; i++)
		log.on_stats(make_stats(), true);
}

test(
	"B1 When a track ends with 30 s or more listened and sound " +
		"heard, then POST /log is sent once with {summary, lane} and " +
		"refresh_library runs after it",
	async () =>
{
	const fake = make_fake();
	fake.answers["/library"] = { n: 2, fields: { I: [-14, -12] } };
	const log = playlog_create(fake.deps);
	const a: t_now = { trackid: "a", title: "A" };
	const b: t_now = { trackid: "b" };
	log.on_track_change(null, a, null, CTX);
	listen(log, 31);
	log.on_track_change(a, b, make_stats(), CTX);
	await settle();
	assert.equal(fake.posts.length, 1);
	assert.equal(fake.posts[0].url, "/log");
	const body = fake.posts[0].body as
		{ summary: { trackid: string }; lane: unknown };
	assert.equal(body.summary.trackid, "a");
	assert.deepEqual(body.lane, LANE);
	assert.ok(fake.fetches.includes("/library"));
	assert.equal(log.library().n, 2);
	assert.equal(fake.library_calls.n, 1);

	/* too short, or nothing heard: no post */
	listen(log, 10);
	log.on_track_change(b, a, make_stats(), CTX);
	listen(log, 31);
	log.on_track_change(a, b, make_stats({ heard: false }), CTX);
	await settle();
	assert.equal(fake.posts.length, 1);
});

test(
	"B2 mean(key) is the mean of the values added for key since the " +
		"scope started, NaN when none",
	() =>
{
	const fake = make_fake();
	const log = playlog_create(fake.deps);
	assert.ok(Number.isNaN(log.mean("crest")));
	log.on_stats(make_stats({ crest: 10 }), true);
	log.on_stats(make_stats({ crest: 14 }), true);
	log.on_stats(make_stats({ crest: NaN }), true);
	/* quiet or not heard: not added */
	log.on_stats(make_stats({ crest: 100, level: -65 }), true);
	log.on_stats(make_stats({ crest: 100, heard: false }), true);
	assert.equal(log.mean("crest"), 12);
	assert.equal(log.mean("low"), 2);
	log.reset_means();
	assert.ok(Number.isNaN(log.mean("crest")));
	log.on_stats(make_stats({ crest: 4 }), true);
	log.on_track_change(null, { trackid: "x" }, null, CTX);
	assert.ok(Number.isNaN(log.mean("crest")));
});

test(
	"B3 playlog_summary has the same keys as the old summary: TP is " +
		"the maximum, the listed keys are means, the rest are end " +
		"values",
	() =>
{
	const means: Record<string, number> = { PSR: 1, crest: 2, onsetRate: 3 };
	const names = ["centroid", "flatness", "slope", "side", "corr", "lowSide"];
	names.forEach((k, i) => { means[k] = 10 + i; });
	BAL.forEach((_, i) => { means[`bal${i}`] = 20 + i; });
	means.low = 30;
	const now: t_now = { trackid: "t", title: "T", length: 200 };
	const sum = playlog_summary({
		now, stats: make_stats({ TPmax: -0.5, TP: -9, PSR: 99 }), means,
		listened_s: 45, played_at: 777, ctx: CTX,
	});
	const keys = Object.keys(sum).sort();
	const want = new Set([...LIBRARY_FIELDS, ...LOG_FIELDS]);
	assert.deepEqual(keys, [...want].sort());
	assert.equal(sum.TP, -0.5);
	assert.equal(sum.PSR, 1);
	assert.equal(sum.crest, 2);
	assert.equal(sum.bal7, 27);
	assert.equal(sum.low, 30);
	assert.equal(sum.I, -14);
	assert.equal(sum.keyR, 0.8);
	assert.equal(sum.listened, 45);
	assert.equal(sum.played_at, 777);
	assert.equal(sum.tap, "track");
	assert.equal(sum.volComp, 1.5);
	assert.equal(sum.title, "T");
});

test(
	"B4 percentile(field, v) is the share of library values below " +
		"v, or NaN with fewer than 5 values or a non-finite v",
	async () =>
{
	const fake = make_fake();
	fake.answers["/library"] = {
		n: 6, fields: { I: [-20, -18, -16, -14, -12, -10], few: [1, 2, 3, 4] },
	};
	const log = playlog_create(fake.deps);
	await log.refresh_library();
	assert.equal(log.percentile("I", -15), 3 / 6);
	assert.equal(log.percentile("I", -16), 2 / 6);
	assert.equal(log.percentile("I", -30), 0);
	assert.equal(log.percentile("I", 0), 1);
	assert.ok(Number.isNaN(log.percentile("few", 2)));
	assert.ok(Number.isNaN(log.percentile("none", 2)));
	assert.ok(Number.isNaN(log.percentile("I", NaN)));
});

test(
	"B5 balance_medians() is the median of bal0..bal7 over the " +
		"library, or null when none is finite",
	async () =>
{
	const fake = make_fake();
	const log = playlog_create(fake.deps);
	assert.equal(log.balance_medians(), null);
	const fields: Record<string, number[]> = {};
	BAL.forEach((_, i) => { fields[`bal${i}`] = [i - 1, i, i + 1]; });
	fake.answers["/library"] = { n: 3, fields };
	await log.refresh_library();
	assert.deepEqual(log.balance_medians(), BAL.map((_, i) => i));
	/* a replayed track: the same n, new values, new medians */
	BAL.forEach((_, i) => { fields[`bal${i}`] = [i, i + 1, i + 2]; });
	fake.answers["/library"] = { n: 3, fields };
	await log.refresh_library();
	assert.deepEqual(log.balance_medians(), BAL.map((_, i) => i + 1));
	fake.answers["/library"] = { n: 4, fields: { I: [1, 2, 3, 4, 5] } };
	await log.refresh_library();
	assert.equal(log.balance_medians(), null);
});

test(
	"B6 When /track answers for the current track, then " +
		"track_info() is its plays and last, and on_ghost(lane) gets " +
		"the last play's lane; an answer for another track is ignored",
	async () =>
{
	const fake = make_fake();
	const last = { trackid: "a", I: -13 };
	fake.answers["/track?id=a"] = { plays: 3, last, lane: LANE };
	fake.answers["/track?id=b"] = { plays: 9, last: null, lane: LANE };
	const log = playlog_create(fake.deps);
	log.on_track_change(null, { trackid: "a" }, null, CTX);
	assert.deepEqual(log.track_info(), { plays: 0, last: null });
	await settle();
	assert.deepEqual(log.track_info(), { plays: 3, last });
	assert.deepEqual(fake.ghosts, [LANE]);
	/* a slow answer for a track that is no longer current */
	log.on_track_change({ trackid: "a" }, { trackid: "b" }, null, CTX);
	log.on_track_change({ trackid: "b" }, { trackid: "c" }, null, CTX);
	await settle();
	assert.deepEqual(log.track_info(), { plays: 0, last: null });
	assert.equal(fake.ghosts.length, 1);
	assert.ok(fake.fetches.includes("/track?id=b"));
});

test(
	"B7 When the server has no database or the fetch fails, then " +
		"the old values stay and nothing throws",
	async () =>
{
	const fake = make_fake();
	fake.answers["/library"] = { n: 1, fields: { I: [1] } };
	fake.answers["/track?id=a"] = { plays: 2, last: null };
	const log = playlog_create(fake.deps);
	await log.refresh_library();
	log.on_track_change(null, { trackid: "a" }, null, CTX);
	await settle();
	assert.equal(log.track_info().plays, 2);
	fake.fail.fetch = true;
	fake.fail.post = true;
	await log.refresh_library();
	assert.equal(log.library().n, 1);
	log.on_track_change(null, { trackid: "b" }, null, CTX);
	await settle();
	assert.deepEqual(log.track_info(), { plays: 0, last: null });
	/* a reply that is not what we expect is ignored too */
	fake.fail.fetch = false;
	fake.answers["/library"] = "no db";
	fake.answers["/track?id=c"] = null;
	await log.refresh_library();
	assert.equal(log.library().n, 1);
	log.on_track_change(null, { trackid: "c" }, null, CTX);
	await settle();
	listen(log, 31);
	log.on_track_change({ trackid: "c" }, { trackid: "d" }, make_stats(), CTX);
	await settle();
	assert.equal(fake.posts.length, 1);
	assert.equal(fake.ghosts.length, 0);
});
