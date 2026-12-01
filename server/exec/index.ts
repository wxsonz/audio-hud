// server/exec: run or watch an external program; the only place that spawns.
// Moved from server.ts lines 19-24 (run), 106-120, 150-163, 168-180 (the
// three watch loops). Contract: CONTRACT.md.
import type { ChildProcess } from "node:child_process";

export type t_exec =
{
	run: (
		cmd: string, args: string[], timeout_ms?: number) => Promise<string>;
	spawn: (cmd: string, args: string[]) => ChildProcess;
};

export type t_watch_spec =
{
	cmd: string;
	args: string[];
	on_text: (chunk: string) => void;
	restart_ms?: number;
};

export function exec_create(env?: Record<string, string>): t_exec
{
	throw new Error("not built yet");
}

export function exec_watch(exec: t_exec, spec: t_watch_spec): () => void
{
	throw new Error("not built yet");
}
