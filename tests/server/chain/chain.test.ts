// Tests of server/chain, one per behaviour of its CONTRACT.md (PROOF-2).
// The system programs are the shims of tests/golden/server_harness.ts; the
// clock and the clients are fields of the deps that each test sets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import {
	chain_default_quantum, chain_parse_pw_top, chain_start,
} from "../../../server/chain/index.ts";
import type {
	t_chain_deps, t_chain_poller,
} from "../../../server/chain/index.ts";
import { exec_create } from "../../../server/exec/index.ts";
import type { t_chain } from "../../../shared/index.ts";
import { golden_read } from "../../golden/golden.ts";
import {
	base_scenario, write_easy_effects,
} from "../../golden/server_fixtures.ts";
import { make_shims, sleep_ms } from "../../golden/server_harness.ts";
import type { t_shims } from "../../golden/server_harness.ts";

type t_call = { cmd: string; args: string[] };
type t_probe = { clients: boolean; now_ms: number; published: string[] };
type t_scenario = Record<string, unknown>;
type t_named = { name: string };

function probe_create(): t_probe
{
	return { clients: false, now_ms: 0, published: [] };
}

/* a temp root with the shims, the scenario and an Easy Effects db */
function rig_create(scenario: t_scenario): t_shims
{
	const root = mkdtempSync(`${tmpdir()}/audio-hud-chain-`);
	const shims = make_shims(root, scenario);

	write_easy_effects(root);
	return shims;
}

function rig_stop(rig: t_shims): void
{
	rmSync(rig.root, { recursive: true, force: true });
}

function scenario_write(rig: t_shims, scenario: t_scenario): void
{
	writeFileSync(`${rig.fake_dir}/scenario.json`, JSON.stringify(scenario));
}

function chain_create(rig: t_shims, probe: t_probe): t_chain_poller
{
	const deps: t_chain_deps = {
		exec: exec_create({ PATH: rig.bin, FAKE_DIR: rig.fake_dir }),
		publish: (_name, text) =>
		{
			probe.published.push(text);
		},
		has_clients: () => probe.clients,
		ee_db: `${rig.root}/ee_db`,
		ee_presets: `${rig.root}/ee_presets`,
		now: () => probe.now_ms,
	};

	return chain_start(deps);
}

/* one poll and nothing else: a client is set for the call only, so a timer
 * tick (which needs a client) sees none and starts nothing */
async function poll_once(
	poller: t_chain_poller, probe: t_probe): Promise<void>
{
	probe.clients = true;
	const done = poller.poll_now();

	probe.clients = false;
	await done;
}

/* every call the shims logged, or only those of one program */
function calls_of(rig: t_shims, cmd?: string): t_call[]
{
	/* 1. the log, empty when nothing was called yet */
	let text = "";

	try
	{
		text = readFileSync(`${rig.fake_dir}/calls.log`, "utf8");
	}
	catch
	{
		return [];
	}
	/* 2. the calls, or the calls of one program */
	const all = text.split("\n").filter(Boolean)
		.map((line) => JSON.parse(line) as t_call);

	return cmd ? all.filter((c) => c.cmd === cmd) : all;
}

/* one poll of a scenario: the first chain it publishes, and its calls */
async function chain_once(
	scenario: t_scenario): Promise<{ chain: t_chain; calls: t_call[] }>
{
	/* 1. one poll in a rig of its own */
	const rig = rig_create(scenario);
	const probe = probe_create();

	/* 2. the chain it published, and the calls made */
	try
	{
		await poll_once(chain_create(rig, probe), probe);
		return {
			chain: JSON.parse(probe.published[0]) as t_chain,
			calls: calls_of(rig),
		};
	}
	finally
	{
		rig_stop(rig);
	}
}

test(
	"B1 When the fake programs of tests/golden/server_fixtures.ts answer, "
	+ "then the published chain JSON equals server_events_initial.json key "
	+ "chain_text byte for byte",
	async () =>
	{
		const rig = rig_create(base_scenario());
		const probe = probe_create();

		try
		{
			await poll_once(chain_create(rig, probe), probe);
			const golden = golden_read("server_events_initial") as
				{ chain_text: string };

			assert.equal(probe.published[0], golden.chain_text);
		}
		finally
		{
			rig_stop(rig);
		}
	});

test(
	"B2 When pw-metadata says clock.quantum 256, then graph.defaultQuantum "
	+ "is 256 and chain_default_quantum returns 256; when it says nothing, "
	+ "1024",
	async () =>
	{
		const scenario = base_scenario();
		const rig = rig_create(scenario);
		const probe = probe_create();

		try
		{
			const exec = exec_create({ PATH: rig.bin, FAKE_DIR: rig.fake_dir });

			assert.equal(await chain_default_quantum(exec), 256);
			await poll_once(chain_create(rig, probe), probe);
			const chain = JSON.parse(probe.published[0]) as t_chain;

			assert.equal(chain.graph?.defaultQuantum, 256);
			scenario.metadata = "";
			scenario_write(rig, scenario);
			assert.equal(await chain_default_quantum(exec), 1024);
		}
		finally
		{
			rig_stop(rig);
		}
	});

test(
	"B3 When pw-top shows two iterations, then sink.xruns is the ERR of the "
	+ "LAST one for the default sink",
	() =>
	{
		const text = base_scenario().pw_top as string;

		assert.deepEqual(
			chain_parse_pw_top(text, "alsa_output.test"),
			{ quant: 256, rate: 48000, err: 5 });
		assert.equal(chain_parse_pw_top(text, "easyeffects_sink"), null);
	});

test(
	"B4 When Spotify's sink input exists, then stream has its format, volume "
	+ "%, dB (-Infinity becomes null), corked flag, sink and the other apps "
	+ "on the same sink",
	async () =>
	{
		const golden = golden_read("server_events_initial") as
			{ chain_text: string };
		const want = (JSON.parse(golden.chain_text) as t_chain).stream;
		const { chain } = await chain_once(base_scenario());

		assert.deepEqual(chain.stream, want);

		/* -Infinity dB (a muted stream) is published as null */
		const muted = JSON.stringify(base_scenario())
			.replace("\"-13.31 dB\"", "\"-Infinity dB\"");
		const again = await chain_once(JSON.parse(muted) as t_scenario);

		assert.equal(again.chain.stream?.volumeDb, null);
	});

test(
	"B5 When easyeffects_sink does not exist, then ee is off and easyeffects "
	+ "is NEVER run",
	async () =>
	{
		const scenario = base_scenario();
		const sinks = scenario.sinks as t_named[];

		scenario.sinks = sinks.filter((s) => s.name !== "easyeffects_sink");
		const { chain, calls } = await chain_once(scenario);

		assert.deepEqual(chain.ee, {
			present: false, running: false, bypass: null, preset: null,
			plugins: [], source: null, active: false, state: "off",
		});
		assert.deepEqual(calls.filter((c) => c.cmd === "easyeffects"), []);
	});

test(
	"B6 When Easy Effects runs, then easyeffects -b 3 is asked only when it "
	+ "(re)appears, its rc file changed, or 30 s passed",
	async () =>
	{
		const rig = rig_create(base_scenario());
		const probe = probe_create();
		const poller = chain_create(rig, probe);
		const asks = (): number => calls_of(rig, "easyeffects").length;
		const step = async (now_ms: number): Promise<void> =>
		{
			probe.now_ms = now_ms;
			await poll_once(poller, probe);
		};

		try
		{
			await step(0);
			assert.equal(asks(), 1, "first sight of Easy Effects asks");
			await step(1000);
			assert.equal(asks(), 1, "a quiet second does not ask");
			await step(31000);
			assert.equal(asks(), 2, "30 s later it asks again");
			writeFileSync(`${rig.root}/ee_db/easyeffectsrc`,
				"[Presets]\nlastLoadedOutputPreset=Test Preset\n# edited\n");
			await step(32000);
			assert.equal(asks(), 3, "a changed rc file asks");

			/* Easy Effects goes away, then comes back: it asks again */
			const gone = base_scenario();

			gone.sinks = (gone.sinks as t_named[])
				.filter((s) => s.name !== "easyeffects_sink");
			scenario_write(rig, gone);
			await step(33000);
			assert.equal(asks(), 3, "absent Easy Effects is not asked");
			scenario_write(rig, base_scenario());
			await step(34000);
			assert.equal(asks(), 4, "a reappearing Easy Effects asks");
		}
		finally
		{
			rig_stop(rig);
		}
	});

test(
	"B7 When no client is connected, then no process is started: no timer "
	+ "fires (idle costs zero)",
	async () =>
	{
		const rig = rig_create(base_scenario());
		const probe = probe_create();

		try
		{
			const poller = chain_create(rig, probe);

			await poller.poll_now();
			await sleep_ms(300);
			assert.deepEqual(calls_of(rig), []);
			await poll_once(poller, probe);
			const after = calls_of(rig).length;

			/* the 2 s timer fires at least once here: it sees no client and
			 * must start nothing */
			await sleep_ms(2500);
			assert.equal(calls_of(rig).length, after);
		}
		finally
		{
			rig_stop(rig);
		}
	});
