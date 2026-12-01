// Tests of server/exec, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exec_create, exec_watch } from "../../../server/exec/index.ts";

const SH = "/bin/sh";

/* a fresh temp dir for one test; the test removes it */
function temp_dir(): string
{
	return mkdtempSync(join(tmpdir(), "exec-test-"));
}

/* poll until check() is true, or fail after timeout_ms */
async function wait_for(check: () => boolean, timeout_ms = 5000): Promise<void>
{
	const deadline = Date.now() + timeout_ms;

	while (!check())
	{
		if (Date.now() > deadline)
			throw new Error("timeout waiting for the child");
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
}

/* the numbers written one per line to a file (empty when none yet) */
function read_numbers(file: string): number[]
{
	if (!existsSync(file))
		return [];
	return readFileSync(file, "utf8").split("\n").filter(Boolean).map(Number);
}

/* true when no process with this pid is left */
function is_gone(pid: number): boolean
{
	try
	{
		process.kill(pid, 0);
		return false;
	}
	catch
	{
		return true;
	}
}

function ignore_text(): void
{
	return undefined;
}

test("B1 When the program is missing, then run resolves \"\" and nothing throws", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const out = await exec_create().run("no-such-program-exec-test", []);

	assert.equal(out, "");
});

test("B2 When the program prints, then run resolves its stdout as text", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const out = await exec_create().run(SH, ["-c", "printf 'hello\\nworld'"]);

	assert.equal(out, "hello\nworld");
});

test("B3 When the program runs past timeout_ms, then run resolves \"\" and kills it", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const dir = temp_dir();
	const pid_file = join(dir, "pid");

	try
	{
		const script = `echo $$ > "${pid_file}"; exec sleep 30`;
		const started = Date.now();
		const out = await exec_create().run(SH, ["-c", script], 500);

		assert.equal(out, "");
		assert.ok(Date.now() - started < 5000,
			"run did not wait for the child");
		assert.ok(is_gone(read_numbers(pid_file)[0] ?? 0), "child still alive");
	}
	finally
	{
		rmSync(dir, { recursive: true, force: true });
	}
});

test("B4 When a watched program exits, then it starts again after restart_ms once per exit", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const dir = temp_dir();
	const log = join(dir, "starts");

	try
	{
		const stop = exec_watch(exec_create(), {
			cmd: SH,
			args: ["-c", `date +%s%3N >> "${log}"`],
			on_text: ignore_text,
			restart_ms: 100,
		});

		await wait_for(() => read_numbers(log).length >= 4);
		stop();
		const at = read_numbers(log);

		/* each start follows its exit by restart_ms: a double restart would
		   show as two starts almost together */
		for (let i = 1; i < at.length; i += 1)
			assert.ok(at[i] - at[i - 1] >= 99,
				`gap ${i} was ${at[i] - at[i - 1]} ms`);
	}
	finally
	{
		rmSync(dir, { recursive: true, force: true });
	}
});

test("B5 When the stop function is called, then the child is killed and not restarted", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const dir = temp_dir();
	const log = join(dir, "pids");

	try
	{
		const script = `echo $$ >> "${log}"; exec sleep 30`;
		const stop = exec_watch(exec_create(), {
			cmd: SH,
			args: ["-c", script],
			on_text: ignore_text,
			restart_ms: 50,
		});

		await wait_for(() => read_numbers(log).length >= 1);
		const pid = read_numbers(log)[0] ?? 0;

		stop();
		await new Promise((resolve) => setTimeout(resolve, 400));
		assert.equal(read_numbers(log).length, 1, "started again after stop");
		assert.ok(is_gone(pid), "child still alive after stop");
	}
	finally
	{
		rmSync(dir, { recursive: true, force: true });
	}
});

test("B6 When env is given, then the child sees only that environment", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	process.env.EXEC_TEST_PARENT_ONLY = "parent";
	try
	{
		const exec = exec_create({
			PATH: "/usr/bin:/bin",
			EXEC_TEST_MARK: "only",
		});
		const script = "echo \"[$EXEC_TEST_PARENT_ONLY][$EXEC_TEST_MARK]\"";

		assert.equal(await exec.run(SH, ["-c", script]), "[][only]\n");

		const child = exec.spawn(SH, ["-c", script]);
		let text = "";

		child.stdout?.on("data", (d: Buffer) =>
		{
			text += d.toString();
		});
		await once(child, "close");
		assert.equal(text, "[][only]\n");
	}
	finally
	{
		delete process.env.EXEC_TEST_PARENT_ONLY;
	}
});

test("B7 When a watched program dies, then on_exit runs once per death, before the restart", async () => // style-ok: test title is the behaviour name in CONTRACT.md
{
	const order: string[] = [];
	const base = exec_create();
	const exec = {
		run: base.run,
		spawn: (cmd: string, args: string[]) =>
		{
			order.push("spawn");
			return base.spawn(cmd, args);
		},
	};
	const stop = exec_watch(exec, {
		cmd: SH,
		args: ["-c", "exit 0"],
		on_text: ignore_text,
		restart_ms: 50,
		on_exit: () =>
		{
			order.push("exit");
		},
	});

	await wait_for(() => order.filter((s) => s === "exit").length >= 3);
	stop();
	const seen = order.slice();

	/* the stop kills nothing new: no exit or start may follow it */
	await new Promise((resolve) => setTimeout(resolve, 300));
	assert.deepEqual(order, seen, "on_exit or start after stop");
	/* start, exit, start, exit ...: each exit comes before its restart */
	assert.ok(seen.every((s, i) => s === (i % 2 === 0 ? "spawn" : "exit")),
		`order was ${seen.join(",")}`);
});
