// server/exec: run one program and read its output, or watch one and hand on
// its stdout chunks. The only place that spawns (CONTRACT.md).
// Moved from server.ts: run (19-24), watchMpris, watchDesk and lines (the
// three respawn loops), which now share exec_watch.
import { execFile, spawn } from "node:child_process";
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
	/* once per death, before the restart; not after the stop function */
	on_exit?: () => void;
};

type t_child_opts = { env?: Record<string, string> };

type t_watch_state =
{
	child: ChildProcess | null;
	timer: ReturnType<typeof setTimeout> | null;
	stopped: boolean;
};

const RUN_TIMEOUT_MS = 4000;
const RUN_MAX_BUFFER = 16 << 20;
const RESTART_MS = 3000;

export function exec_create(env?: Record<string, string>): t_exec
{
	/* 1. the child environment: the one given, or the server's own */
	const opts: t_child_opts = env ? { env } : {};

	return {
		run: (cmd, args, timeout_ms = RUN_TIMEOUT_MS) =>
			exec_run(opts, cmd, args, timeout_ms),
		spawn: (cmd, args) => exec_spawn(opts, cmd, args),
	};
}

/* one run: its stdout, or "" for a missing program, a failure or a timeout */
function exec_run(
	opts: t_child_opts, cmd: string, args: string[],
	timeout_ms: number): Promise<string>
{
	return new Promise((resolve) =>
	{
		/* 1. one execFile; a failure or a timeout resolves "" */
		try
		{
			execFile(cmd, args, {
				...opts,
				encoding: "utf8",
				timeout: timeout_ms,
				maxBuffer: RUN_MAX_BUFFER,
			}, (err, out) => resolve(err ? "" : String(out)));
		}
		catch
		{
			resolve("");
		}
	});
}

/* one child with stdout piped; stdin and stderr are ignored */
function exec_spawn(
	opts: t_child_opts, cmd: string, args: string[]): ChildProcess
{
	return spawn(cmd, args, {
		...opts,
		stdio: ["ignore", "pipe", "ignore"],
		windowsHide: process.platform === "win32",
	});
}

export function exec_watch(exec: t_exec, spec: t_watch_spec): () => void
{
	/* 1. the state of this watch: its child, its restart timer, stopped */
	const restart_ms = spec.restart_ms ?? RESTART_MS;
	const state: t_watch_state = { child: null, timer: null, stopped: false };

	/* 2. the next start, after restart_ms, unless stopped */
	function schedule(): void
	{
		if (state.stopped)
			return;
		state.timer = setTimeout(() =>
		{
			state.timer = null;
			start();
		}, restart_ms);
	}

	/* 3. one child; its first death (exit or error) schedules the next */
	function start(): void
	{
		if (state.stopped)
			return;
		let child: ChildProcess;

		try
		{
			child = exec.spawn(spec.cmd, spec.args);
		}
		catch
		{
			schedule();
			return;
		}
		let dead = false;
		const died = (): void =>
		{
			if (dead)
				return;
			dead = true;
			state.child = null;
			/* a child killed by the stop function is not news to the caller */
			if (state.stopped)
				return;
			spec.on_exit?.();
			schedule();
		};

		state.child = child;
		child.stdout?.on("data", (d: Buffer) => spec.on_text(d.toString()));
		child.on("exit", died);
		child.on("error", died);
	}

	/* 4. start now; the returned stop kills the child and cancels the timer */
	start();
	return () =>
	{
		state.stopped = true;
		if (state.timer)
			clearTimeout(state.timer);
		state.timer = null;
		state.child?.kill();
	};
}
