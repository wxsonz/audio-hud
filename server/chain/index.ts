// server/chain: PipeWire and Easy Effects state, published as the `chain`
// event.
// Moved from server.ts lines 28-41, 207-256, 300-379. Contract: CONTRACT.md.
import type { t_exec } from "../exec/index.ts";
import type { t_chain } from "../../shared/index.ts";

export type t_sink = Record<string, unknown>;

export type t_chain_deps =
{
	exec: t_exec;
	publish: (name: "chain", json_text: string) => void;
	has_clients: () => boolean;
	ee_db: string;
	ee_presets: string;
};

export type t_chain_poller = { poll_now: () => void };

export type t_settings = { quantum: number; rate: number; allowed: number[] };

/* one row of pw-top: quantum, rate, errors (xruns) */
export type t_driver = { quant: number; rate: number; err: number };

export function chain_start(deps: t_chain_deps): t_chain_poller
{
	throw new Error("not built yet");
}

export function chain_default_quantum(exec: t_exec): Promise<number>
{
	throw new Error("not built yet");
}

export function chain_list_sinks(exec: t_exec): Promise<t_sink[]>
{
	throw new Error("not built yet");
}

export function chain_default_sink(exec: t_exec): Promise<string>
{
	throw new Error("not built yet");
}

export function chain_parse_settings(text: string): t_settings
{
	throw new Error("not built yet");
}

export function chain_parse_pw_top(
	text: string, sink: string): t_driver | null
{
	throw new Error("not built yet");
}

export function chain_read(deps: t_chain_deps): Promise<t_chain>
{
	throw new Error("not built yet");
}
