// PROOF-3: what the server answers today, started for real against fake
// system programs and a temp HOME. Records status, the headers that matter,
// and the body (JSON as text, big bodies as sha256).
// Not pinned: Windows paths (win/*), real PipeWire/MPRIS/KWin behaviour.
import { after, before, describe, test } from "node:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { golden_check, golden_sha_text } from "./golden.ts";
import
{
	calls, open_events, send, sleep_ms, start_rig, stop_rig, wait_until,
	write_scenario,
} from "./server_harness.ts";
import type { t_reply, t_rig } from "./server_harness.ts";
import { base_scenario, mpris, write_easy_effects } from "./server_fixtures.ts";
import { PAGE_FILE } from "./subject_server.ts";

const KEEP = [
	"content-type", "cache-control", "access-control-allow-origin", "vary",
	"x-tap", "x-sink", "x-sink-desc",
];
const SPOTIFY_ORIGIN = "https://xpui.app.spotify.com";

function shape(r: t_reply, full_body = true): Record<string, unknown>
{
	/* 1. only the headers that matter */
	const headers: Record<string, string> = {};

	for (const k of KEEP)
	{
		if (r.headers[k] !== undefined)
			headers[k] = r.headers[k];
	}
	/* 2. the body as text, or as a hash for big bodies */
	const text = r.body.toString("utf8");

	return {
		status: r.status,
		headers,
		body: full_body ? text : undefined,
		body_sha256: full_body ? undefined : golden_sha_text(r.body),
		body_bytes: full_body ? undefined : r.body.length,
	};
}

/* the volatile `at` (ms since epoch) of a now event is zeroed */
function steady(data: string): string
{
	return data.replace(/"at":\d+/, "\"at\":0");
}

describe("server with fake system programs", () =>
{
	let rig: t_rig;

	before(async () =>
	{
		rig = await start_rig(base_scenario(), write_easy_effects);
	});
	after(() => stop_rig(rig));

	test("pinned host check: only the two local hosts", async () =>
	{
		const hosts = [
			`127.0.0.1:${rig.port}`, `localhost:${rig.port}`, "127.0.0.1:1",
			"evil.example", `evil.example:${rig.port}`,
			`127.0.0.1.evil:${rig.port}`,
		];
		const out: Record<string, unknown> = {};

		for (const h of hosts)
		{
			const key = h.replace(String(rig.port), "PORT");

			out[key] = shape(await send(rig, "GET", "/library", { host: h }));
		}
		golden_check("server_host_check", out);
	});

	test("pinned static routes: page, script routes, unknown paths", async () =>
	{
		const page = await send(rig, "GET", "/");
		const out: Record<string, unknown> = {
			page: shape(page, false),
			page_is_index_html: page.body.equals(readFileSync(PAGE_FILE)),
		};

		/* the old module routes: status and type pinned, the body is code */
		const paths = [
			"/hud.js", "/dsp.js", "/worker.js", "/other.js", "/nope",
		];

		for (const p of paths)
		{
			const r = await send(rig, "GET", p);

			out[p] = {
				...shape(r, false),
				body_sha256: undefined,
				body_bytes: undefined,
			};
		}
		out["POST /"] = shape(await send(rig, "POST", "/"), false);
		out["/win"] = shape(await send(rig, "GET", "/win"));
		golden_check("server_static_routes", out);
	});

	test("pinned /theme: huewire, fallback scheme, none, CORS", async () =>
	{
		const cache = `${rig.root}/cache`;
		const huewire = {
			schemes: { single: { bg: "#101010", fg: "#eeeeee" } },
		};
		const gcs = {
			schemes: { dark: { bg: "#202020" }, light: { bg: "#fafafa" } },
		};
		const out: Record<string, unknown> = {};

		out.none = shape(await send(rig, "GET", "/theme"));
		mkdirSync(`${cache}/ghostty_colour_sync`, { recursive: true });
		const gcs_file = `${cache}/ghostty_colour_sync/scheme.json`;

		writeFileSync(gcs_file, JSON.stringify(gcs));
		out.gcs_only = shape(await send(rig, "GET", "/theme"));
		mkdirSync(`${cache}/huewire`, { recursive: true });
		writeFileSync(`${cache}/huewire/scheme.json`, JSON.stringify(huewire));
		out.huewire_wins = shape(await send(rig, "GET", "/theme"));
		out.cors_spotify = shape(await send(rig, "GET", "/theme",
			{ headers: { origin: SPOTIFY_ORIGIN } }));
		out.cors_other = shape(await send(rig, "GET", "/theme",
			{ headers: { origin: "https://example.test" } }));
		golden_check("server_theme", out);
	});

	test("pinned /layout: empty, bad PUT, good PUT, file text", async () =>
	{
		const good = {
			cur: 1,
			layouts: [{ name: "mix", slots: [{ id: "spec", w: 1 }] }],
			sources: { mode: "all", apps: [] },
		};
		const out: Record<string, unknown> = {};
		const file = `${rig.root}/config/audio-hud/layout.json`;

		out.get_empty = shape(await send(rig, "GET", "/layout"));
		out.put_not_json = shape(
			await send(rig, "PUT", "/layout", { body: "nope" }));
		out.put_no_layouts = shape(await send(rig, "PUT", "/layout",
			{ body: JSON.stringify({ cur: 0 }) }));
		out.put_layouts_not_array = shape(await send(rig, "PUT", "/layout",
			{ body: JSON.stringify({ layouts: "x" }) }));
		out.put_good = shape(await send(rig, "PUT", "/layout",
			{ body: JSON.stringify(good) }));
		out.file_text = readFileSync(file, "utf8");
		out.get_after = shape(await send(rig, "GET", "/layout"));
		golden_check("server_layout", out);
	});

	test("pinned play log: /log, /track, /library JSON shapes", async () =>
	{
		const bal = (k: number): Record<string, number> =>
			Object.fromEntries(
				Array.from({ length: 8 }, (_, i) => [`bal${i}`, k + i]));
		const play = (trackid: string, at: number, I: number): string =>
			JSON.stringify({
				summary: {
					trackid, title: `T ${trackid}`, artist: "A", length: 200,
					played_at: at, listened: 190, I, LRA: 5, TP: -1, PLR: 10,
					PSR: 8, DR: 9, bpm: 120, centroid: 1500, slope: -3,
					side: 0.2, onsetRate: 3, low: 1, ...bal(-2),
				},
				lane: { res: 0.5, m: [-20, null, -18], lo: [-30, null, -28],
					mid: [-25, null, -22], hi: [-40, null, -38] },
			});
		const out: Record<string, unknown> = {};
		const post = (body: string): Promise<t_reply> =>
			send(rig, "POST", "/log", { body });

		out.empty_track = shape(await send(rig, "GET", "/track?id=a"));
		out.empty_library = shape(await send(rig, "GET", "/library"));
		out.bad_not_json = shape(await post("nope"));
		out.bad_no_summary = shape(await post("{}"));
		out.bad_no_trackid = shape(
			await post(JSON.stringify({ summary: { title: "x" } })));
		out.ok_a1 = shape(await post(play("a", 1000, -14)));
		out.ok_b = shape(await post(play("b", 2000, -9)));
		out.ok_a2 = shape(await post(play("a", 3000, -16)));
		out.ok_no_lane = shape(await post(JSON.stringify({
			summary: { trackid: "c", played_at: 4000, I: -20, bpm: 90 },
		})));
		out.track_a = shape(await send(rig, "GET", "/track?id=a"));
		out.track_c = shape(await send(rig, "GET", "/track?id=c"));
		out.track_missing = shape(await send(rig, "GET", "/track?id=zzz"));
		out.track_no_id = shape(await send(rig, "GET", "/track"));
		out.library = shape(await send(rig, "GET", "/library"));
		golden_check("server_play_log", out);
	});

	test("pinned /events: the first now, chain and vis events", async () =>
	{
		const s = open_events(rig);

		await s.wait_for(1, "now");
		await s.wait_for(1, "chain");
		await s.wait_for(1, "vis");
		s.close();
		const first = (name: string): string =>
			steady(s.events.find((e) => e.event === name)?.data ?? "");

		golden_check("server_events_initial", {
			now: JSON.parse(first("now")),
			chain: JSON.parse(first("chain")),
			vis: JSON.parse(first("vis")),
			now_text: first("now"),
			chain_text: first("chain"),
			vis_text: first("vis"),
		});
	});

	test("pinned /events: a player change sends a new now", async () =>
	{
		const s = open_events(rig);

		await s.wait_for(1, "now");
		const paused = { ...base_scenario(), mpris: mpris("Paused", 90000000) };

		write_scenario(rig, paused);
		writeFileSync(`${rig.fake_dir}/poke_mpris`, "");
		await s.wait_for(2, "now");
		s.close();
		const nows = s.events.filter((e) => e.event === "now")
			.map((e) => steady(e.data));

		write_scenario(rig, base_scenario());
		golden_check("server_events_now_change", nows);
	});

	test("pinned /pcm taps: pw-record arguments, headers, bytes", async () =>
	{
		const out: Record<string, unknown> = {};
		const record_args = (): unknown =>
			calls(rig, "pw-record").map((c) => c.args).at(-1);

		for (const tap of ["track", "heard", "alsa_output.test", ""])
		{
			const r = await send(rig, "GET", `/pcm${tap ? `?tap=${tap}` : ""}`);

			out[tap || "default"] = {
				reply: { ...shape(r, false), body_bytes: r.body.length,
					body_hex: r.body.toString("hex") },
				pw_record_args: record_args(),
			};
		}
		golden_check("server_pcm_taps", out);
	});
});

describe("server: the apps source links only the chosen apps", () =>
{
	let rig: t_rig;

	before(async () =>
	{
		const sc = { ...base_scenario(), record_keep_ms: 1500 };

		rig = await start_rig(sc, write_easy_effects);
	});
	after(() => stop_rig(rig));

	test("pinned /pcm?tap=apps: node, headers and pw-link calls", async () =>
	{
		const out: Record<string, unknown> = {};
		const variants = [
			"only=spotify", "except=spotify", "only=spotify,discord",
		];

		for (const v of variants)
		{
			const before_links = calls(rig, "pw-link").length;
			const req = send(rig, "GET", `/pcm?tap=apps&${v}`);

			await sleep_ms(900);
			const r = await req;
			const made = calls(rig, "pw-link").slice(before_links);
			const links = made.map((c) => c.args);

			out[v] = {
				reply: { ...shape(r, false), body_hex: r.body.toString("hex") },
				pw_record_args: calls(rig, "pw-record").at(-1)?.args,
				links,
			};
			await sleep_ms(300);
		}
		golden_check("server_pcm_apps", out);
	});
});

describe("server on KWin: off screen and Simple Grid", () =>
{
	let rig: t_rig;

	before(async () =>
	{
		const kwin = { current: "desk-1", window_desks: ["desk-2"] };

		rig = await start_rig({ ...base_scenario(), kwin }, write_easy_effects);
	});
	after(() => stop_rig(rig));

	test("pinned vis: off screen, grid up, grid down", async () =>
	{
		/* the start-up check must be over, or the first event is a race */
		await wait_until(() => calls(rig, "busctl").some((c) =>
			c.args.includes("getWindowInfo") && c.args.includes("win-1")),
		"the first KWin window check");
		await sleep_ms(200);
		const s = open_events(rig);
		const vis = (): string[] =>
			s.events.filter((e) => e.event === "vis").map((e) => e.data);
		const out: Record<string, unknown> = {};

		await s.wait_for(1, "vis");
		await sleep_ms(600);
		out.initial = vis();
		out.grid_up = shape(await send(rig, "POST", "/vis?grid=1&s=0"));
		await s.wait_for(2, "vis");
		out.after_grid_up = vis();
		out.grid_two_screens = shape(
			await send(rig, "POST", "/vis?grid=1&s=1"));
		out.grid_down_one = shape(await send(rig, "POST", "/vis?grid=0&s=0"));
		await sleep_ms(300);
		out.after_one_screen_down = vis();
		out.grid_down_all = shape(await send(rig, "POST", "/vis?grid=0&s=1"));
		await sleep_ms(600);
		out.after_grid_down = vis();
		s.close();
		golden_check("server_vis_kwin", out);
	});
});

describe("server without KWin", () =>
{
	let rig: t_rig;

	before(async () =>
	{
		rig = await start_rig(base_scenario(), write_easy_effects);
	});
	after(() => stop_rig(rig));

	test("pinned vis: unknown KWin stays visible", async () =>
	{
		const s = open_events(rig);

		await s.wait_for(1, "vis");
		await sleep_ms(500);
		s.close();
		golden_check("server_vis_no_kwin",
			s.events.filter((e) => e.event === "vis").map((e) => e.data));
	});
});
