// server/chain: Easy Effects state (running, bypassed, the plugin stack). It
// never starts the app: `easyeffects -b 3` runs only while it is there.
// Moved from server.ts lines 207-256. Its memory lives in t_ee_state.
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { t_exec } from "../exec/index.ts";
import type { t_chain_ee, t_chain_plugin } from "../../shared/index.ts";
import { as_obj, json_parse } from "./chain_json.ts";

export type t_ee_deps =
{
	exec: t_exec;
	ee_db: string;
	ee_presets: string;
	now: () => number;
};

/* what is remembered between polls: the last answer of `easyeffects -b 3` */
export type t_ee_state =
{
	bypass: boolean | null;
	asked_at: number;
	rc_mtime: number;
	was_running: boolean;
};

const NODE_PREFIX = "node.name = \"";
const ASK_EVERY_MS = 30000;
const ASK_TIMEOUT_MS = 4000;
/* help: "1 to enable, 2 to disable"; the query answers in those terms */
const BYPASS_ANSWER = new Map<string, boolean>([["1", true], ["2", false]]);

export function ee_state_create(): t_ee_state
{
	return { bypass: null, asked_at: 0, rc_mtime: -1, was_running: false };
}

function ee_off(): t_chain_ee
{
	return {
		present: false, running: false, bypass: null, preset: null,
		plugins: [], source: null, active: false, state: "off",
	};
}

function mtime(path: string): number
{
	try
	{
		return statSync(path).mtimeMs;
	}
	catch
	{
		return 0;
	}
}

function read_text(path: string): string
{
	try
	{
		return readFileSync(path, "utf8");
	}
	catch
	{
		return "";
	}
}

/* 1. the bypass query starts a Qt client (about 0.2 s): ask only when EE
 * appeared, its config file changed, or 30 s passed */
async function ee_ask_bypass(deps: t_ee_deps, st: t_ee_state): Promise<void>
{
	/* 1. the config file's time and the clock */
	const rc_mtime = mtime(`${deps.ee_db}/easyeffectsrc`);
	const now = deps.now();

	/* 2. skip when the answer is still fresh */
	if (st.was_running && rc_mtime === st.rc_mtime
		&& now - st.asked_at <= ASK_EVERY_MS)
		return;
	/* 3. ask, and remember when and against which config */
	st.was_running = true;
	st.rc_mtime = rc_mtime;
	st.asked_at = now;
	const answer = await deps.exec.run(
		"easyeffects", ["-b", "3"], ASK_TIMEOUT_MS);
	const out = answer.trim();

	st.bypass = BYPASS_ANSWER.get(out) ?? null;
}

/* the preset named in the settings file, or null */
function ee_preset(ee_db: string): string | null
{
	const m = read_text(`${ee_db}/easyeffectsrc`)
		.match(/^lastLoadedOutputPreset=(.*)$/m);
	const name = m ? m[1].trim() : "";

	return name === "" ? null : name;
}

/* one plugin rc file: its [soe][Name#n] groups that hold bypass=true */
function ee_scan_rc(text: string, off: Set<string>): void
{
	/* 1. the group a line belongs to: [soe][Name#n] opens one, any other
	 * section closes it */
	let group = "";

	for (const line of text.split("\n"))
	{
		/* 2. a group header, a section end, or a bypass line of a group */
		const g = line.match(/^\[soe\]\[([A-Za-z]+)#(\d+)\]\s*$/);

		if (g)
		{
			group = `${g[1].toLowerCase()}#${g[2]}`;
			continue;
		}
		if (line.startsWith("["))
		{
			group = "";
			continue;
		}
		if (group && /^bypass=true\s*$/.test(line))
			off.add(group);
	}
}

/* every bypassed plugin, across the plugin rc files of the db */
function ee_bypassed(ee_db: string): Set<string>
{
	/* 1. the db files, or none when the db is missing */
	const off = new Set<string>();
	let files: string[] = [];

	try
	{
		files = readdirSync(ee_db);
	}
	catch
	{
		return off;
	}
	/* 2. the plugin files, each scanned for its bypassed groups */
	for (const f of files)
	{
		if (!f.endsWith("rc") || f === "easyeffectsrc")
			continue;
		ee_scan_rc(read_text(`${ee_db}/${f}`), off);
	}
	return off;
}

/* the plugin order of the loaded preset; [] when it cannot be read */
function preset_order(ee_presets: string, preset: string | null): string[]
{
	if (preset === null)
		return [];
	const doc = as_obj(json_parse(read_text(`${ee_presets}/${preset}.json`)));
	const order = as_obj(doc.output).plugins_order;

	if (!Array.isArray(order))
		return [];
	return order.filter((x): x is string => typeof x === "string");
}

/* 1. the stack: EE's filter nodes in the graph when it exposes them, else
 * the loaded preset's plugin order */
async function ee_stack(
	deps: t_ee_deps, preset: string | null):
	Promise<{ ids: string[]; source: string }>
{
	const out = await deps.exec.run("pw-cli", ["ls", "Node"]);
	const nodes = out.match(/node\.name = "ee_soe_[^"]+"/g) ?? [];
	const ids = nodes
		.map((n) => n.slice(NODE_PREFIX.length, -1).replace(/^ee_soe_/, ""))
		.filter((n) => !/^(output_level|spectrum)$/.test(n));

	if (ids.length)
		return { ids, source: "graph" };
	return { ids: preset_order(deps.ee_presets, preset), source: "preset" };
}

function ee_plugin(id: string, off: Set<string>): t_chain_plugin
{
	const [base, n = "0"] = id.split("#");
	const key = `${base.replace(/_/g, "").toLowerCase()}#${n}`;

	return { id, name: base, bypass: off.has(key) };
}

function ee_state_name(bypass: boolean | null, count: number, live: number):
	string
{
	if (bypass)
		return "bypassed";
	if (count === 0)
		return "empty";
	if (live === 0)
		return "all bypassed";
	return "active";
}

/* the Easy Effects part of `chain`. `sink_names` are the names of the sinks
 * that exist now; without `easyeffects_sink` the app is off and never asked */
export async function ee_read(
	deps: t_ee_deps, st: t_ee_state, sink_names: unknown[]):
	Promise<t_chain_ee>
{
	/* 1. no sink, no app: nothing is started to find out */
	if (!sink_names.includes("easyeffects_sink"))
	{
		st.was_running = false;
		st.bypass = null;
		return ee_off();
	}
	/* 2. the bypass answer, the preset and the plugins */
	await ee_ask_bypass(deps, st);
	const preset = ee_preset(deps.ee_db);
	const off = ee_bypassed(deps.ee_db);
	const stack = await ee_stack(deps, preset);
	const plugins = stack.ids.map((id) => ee_plugin(id, off));
	const live = plugins.filter((p) => !p.bypass).length;

	return {
		present: true,
		running: true,
		bypass: st.bypass,
		preset,
		plugins,
		source: stack.source,
		active: st.bypass !== true && live > 0,
		state: ee_state_name(st.bypass, plugins.length, live),
	};
}
