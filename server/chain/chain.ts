// server/chain: the PipeWire chain (quantum, default sink, xruns, Spotify's
// stream, apps) as the `chain` event. Contract: CONTRACT.md. The Easy Effects
// part is in chain_ee.ts. Moved from server.ts lines 28-41 and 300-379.
import type { t_exec } from "../exec/index.ts";
import type {
	t_chain, t_chain_app, t_chain_stream,
} from "../../shared/index.ts";
import {
	as_list, as_obj, finite_or_null, json_parse, text_or,
} from "./chain_json.ts";
import type { t_obj } from "./chain_json.ts";
import { ee_read, ee_state_create } from "./chain_ee.ts";
import type { t_ee_state } from "./chain_ee.ts";

export type t_sink = t_obj;

export type t_settings = { quantum: number; rate: number; allowed: number[] };

/* one row of pw-top: quantum, rate, errors (xruns) */
export type t_driver = { quant: number; rate: number; err: number };

export type t_chain_deps =
{
	exec: t_exec;
	publish: (name: "chain", json_text: string) => void;
	has_clients: () => boolean;
	ee_db: string;
	ee_presets: string;
	now: () => number;
};

/* poll_now resolves when its poll is published, or skipped (no client) */
export type t_chain_poller = { poll_now: () => Promise<void> };

/* what one read remembers: the last pw-top reading and Easy Effects */
type t_read_state =
{
	driver: { at: number; sink: string; v: t_driver | null };
	ee: t_ee_state;
};

/* the poller: the read memory, and what was last published */
type t_chain_state =
{
	read: t_read_state;
	/* the read in flight: a poll during it waits for that one */
	polling: Promise<void> | null;
	last_json: string;
	timer: ReturnType<typeof setInterval> | null;
};

const POLL_MS = 2000;
const DRIVER_TTL_MS = 6000;
const PW_TOP_TIMEOUT_MS = 8000;
const DEFAULT_QUANTUM = 1024;
const DEFAULT_RATE = 48000;
/* "float32le 2ch 48000Hz": format, channels, rate */
const SPEC = /^(\S+)\s+(\d+)ch\s+(\d+)Hz/;
const PW_TOP_HEADER = /^\s*S\s+ID\s+QUANT/;
const OWN_NODE = /^(ee_|audio-hud)/;

/* the settings of `pw-metadata -n settings 0`: one key:'name' value:'v' line */
function setting_value(text: string, key: string): string | null
{
	const esc = key.replace(/\./g, "\\.");
	const m = text.match(new RegExp(`key:'${esc}' value:'([^']*)'`));

	return m ? m[1] : null;
}

export function chain_parse_settings(text: string): t_settings
{
	const q = Number(setting_value(text, "clock.quantum") ?? 0);
	const r = Number(setting_value(text, "clock.rate") ?? 0);
	const allowed = (setting_value(text, "clock.allowed-rates") ?? "")
		.match(/\d+/g)?.map(Number) ?? [];

	return {
		quantum: q > 0 ? q : DEFAULT_QUANTUM,
		rate: r > 0 ? r : DEFAULT_RATE,
		allowed,
	};
}

/* a pw-top row of the default sink: S ID QUANT RATE ... ERR FORMAT NAME */
function is_driver_row(c: string[], sink: string): boolean
{
	if (c.length < 9 || c[c.length - 1] !== sink || c[0] === "S")
		return false;
	return !/^[+=]$/.test(c[c.length - 2]);
}

export function chain_parse_pw_top(text: string, sink: string): t_driver | null
{
	/* 1. the last iteration starts at the last header line */
	const lines = text.split("\n");
	let start = 0;

	for (let i = 0; i < lines.length; i++)
	{
		if (PW_TOP_HEADER.test(lines[i]))
			start = i;
	}
	/* 2. the first row of the sink in that iteration */
	for (const line of lines.slice(start + 1))
	{
		const c = line.trim().split(/\s+/);

		if (is_driver_row(c, sink))
			return {
				quant: Number(c[2]) || 0,
				rate: Number(c[3]) || 0,
				err: Number(c[8]) || 0,
			};
	}
	return null;
}

export async function chain_default_quantum(exec: t_exec): Promise<number>
{
	const text = await exec.run("pw-metadata", ["-n", "settings", "0"]);

	return chain_parse_settings(text).quantum;
}

export async function chain_list_sinks(exec: t_exec): Promise<t_sink[]>
{
	const text = await exec.run("pactl", ["-f", "json", "list", "sinks"]);

	return as_list(json_parse(text));
}

export async function chain_default_sink(exec: t_exec): Promise<string>
{
	return (await exec.run("pactl", ["get-default-sink"])).trim();
}

/* the first channel of a volume map ({ "front-left": {...}, ... }) */
function first_volume(v: unknown): t_obj | null
{
	const channels = Object.values(as_obj(v));

	return channels.length ? as_obj(channels[0]) : null;
}

/* the pw-top reading of the sink: kept 6 s for the same sink */
async function read_driver(
	deps: t_chain_deps, st: t_read_state, sink: string):
	Promise<t_driver | null>
{
	const cache = st.driver;

	if (cache.sink === sink && deps.now() - cache.at < DRIVER_TTL_MS)
		return cache.v;
	const out = await deps.exec.run(
		"pw-top", ["-b", "-n", "2"], PW_TOP_TIMEOUT_MS);
	const v = chain_parse_pw_top(out, sink);

	st.driver = { at: deps.now(), sink, v };
	return v;
}

/* Spotify's sink input, or null when it plays into nothing we can see */
function read_stream(inputs: t_obj[], sinks: t_obj[]): t_chain_stream | null
{
	/* 1. find the input */
	const si = inputs.find((i) => /spotify/i.test(
		text_or(as_obj(i.properties)["application.name"], "")));

	if (!si)
		return null;
	/* 2. its format, volume and sink */
	const props = as_obj(si.properties);
	const spec = text_or(si.sample_specification, "");
	const m = spec.match(SPEC);
	const vol = first_volume(si.volume);
	const pct = vol ? parseInt(String(vol.value_percent), 10) : NaN;
	const db = vol ? parseFloat(String(vol.db)) : NaN;
	const target = sinks.find((s) => s.index === si.sink);
	/* 3. other apps mixed into the same sink: they spoil the measurement */
	const others = inputs
		.filter((i) => i !== si && !i.corked && i.sink === si.sink)
		.map((i) => text_or(as_obj(i.properties)["application.name"], "?"));

	return {
		app: text_or(props["application.name"], ""),
		format: m ? m[1] : spec,
		rate: m ? Number(m[3]) : 0,
		channels: m ? Number(m[2]) : 0,
		volumePct: finite_or_null(pct),
		volumeDb: finite_or_null(db),
		corked: !!si.corked,
		sink: target && typeof target.name === "string" ? target.name : null,
		others,
	};
}

/* every playing or paused app stream, except our own */
function read_apps(inputs: t_obj[]): t_chain_app[]
{
	/* 1. our own streams are left out */
	const others = inputs.filter((i) => !OWN_NODE.test(
		text_or(as_obj(i.properties)["node.name"], "")));

	/* 2. each stream as the page shows it */
	return others.map((i) =>
	{
		const props = as_obj(i.properties);
		const vol = first_volume(i.volume);
		const db = vol ? parseFloat(String(vol.db)) : NaN;

		return {
			app: text_or(props["application.name"], "?"),
			node: text_or(props["node.name"], ""),
			corked: !!i.corked,
			volumeDb: finite_or_null(db),
		};
	});
}

/* one read of the whole chain: the programs answer together, then pw-top
 * (cached) and Easy Effects */
async function chain_read(
	deps: t_chain_deps, st: t_read_state): Promise<t_chain>
{
	/* 1. the pactl and pw-metadata answers, read together */
	const [inputs_raw, sinks_raw, def_raw, settings_raw] = await Promise.all([
		deps.exec.run("pactl", ["-f", "json", "list", "sink-inputs"]),
		deps.exec.run("pactl", ["-f", "json", "list", "sinks"]),
		deps.exec.run("pactl", ["get-default-sink"]),
		deps.exec.run("pw-metadata", ["-n", "settings", "0"]),
	]);
	const inputs = as_list(json_parse(inputs_raw));
	const sinks = as_list(json_parse(sinks_raw));
	const def = def_raw.trim();
	const settings = chain_parse_settings(settings_raw);
	/* 2. the quantum and rate the graph runs at, from pw-top when it answers */
	const drv = await read_driver(deps, st, def);
	const ds = as_obj(sinks.find((s) => s.name === def));
	const spec = text_or(ds.sample_specification, "");
	const sm = spec.match(SPEC);
	const quant = drv?.quant || settings.quantum;
	const rate = drv?.rate || (sm ? Number(sm[3]) : settings.rate);
	/* 3. the answer */
	const ee = await ee_read(deps, st.ee, sinks.map((s) => s.name));

	return {
		stream: read_stream(inputs, sinks),
		apps: read_apps(inputs),
		graph: {
			rate: settings.rate,
			quantum: quant,
			defaultQuantum: settings.quantum,
			allowedRates: settings.allowed,
		},
		sink: {
			name: def,
			desc: text_or(ds.description, ""),
			format: sm ? sm[1] : spec,
			rate: sm ? Number(sm[3]) : rate,
			latencyMs: rate ? Math.round((quant / rate) * 10000) / 10 : null,
			xruns: drv?.err ?? 0,
		},
		ee,
	};
}

/* one read, published only when its JSON changed */
async function chain_read_publish(
	deps: t_chain_deps, st: t_chain_state): Promise<void>
{
	try
	{
		/* 1. the read */
		const json = JSON.stringify(await chain_read(deps, st.read));

		/* 2. publish a change only */
		if (json !== st.last_json)
		{
			st.last_json = json;
			deps.publish("chain", json);
		}
	}
	catch
	{
		/* a failed read keeps the last published chain */
	}
	finally
	{
		st.polling = null;
	}
}

/* one poll at a time: a call while one runs gets that same read */
function chain_poll(deps: t_chain_deps, st: t_chain_state): Promise<void>
{
	if (st.polling === null)
		st.polling = chain_read_publish(deps, st);
	return st.polling;
}

/* the 2 s timer: it stops itself as soon as nobody listens */
function chain_tick(deps: t_chain_deps, st: t_chain_state): void
{
	if (!deps.has_clients())
	{
		if (st.timer !== null)
			clearInterval(st.timer);
		st.timer = null;
		return;
	}
	void chain_poll(deps, st);
}

/* the poller: nothing runs until a client listens (idle costs zero) */
export function chain_start(deps: t_chain_deps): t_chain_poller
{
	const st: t_chain_state = {
		read: {
			driver: { at: 0, sink: "", v: null },
			ee: ee_state_create(),
		},
		polling: null,
		last_json: "",
		timer: null,
	};

	return {
		poll_now: () =>
		{
			/* 1. nobody listens: start nothing */
			if (!deps.has_clients())
				return Promise.resolve();
			/* 2. the timer runs while clients listen, and one poll now */
			if (st.timer === null)
			{
				st.timer = setInterval(() => chain_tick(deps, st), POLL_MS);
				st.timer.unref();
			}
			return chain_poll(deps, st);
		},
	};
}
