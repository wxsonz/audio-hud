// Run tsc once per runtime (node, dom, worker). One config for all gives
// duplicate identifiers.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, belongs, folder_arg } from "./check_core.ts";

const CONFIGS = ["node", "dom", "worker"];

/* tsc error lines of one config, as `[name] path(line,col): error ...` */
function run_config(name: string, folder: string | null): string[]
{
	/* 1. tsc's own script, run by this node: no .bin shim (on Windows a
		.cmd that spawnSync cannot start without a shell) */
	const config = `tsconfig.${name}.json`;
	const tsc = join(ROOT, "node_modules", "typescript", "bin", "tsc");

	if (!existsSync(join(ROOT, config)))
		return [];
	const args = [tsc, "-p", config, "--pretty", "false"];
	const run = spawnSync(process.execPath, args,
		{ cwd: ROOT, encoding: "utf8" });

	/* 2. a tsc that did not run is a failure, never zero errors */
	if (run.error || (run.status !== 0 && !/error TS/.test(
		`${run.stdout}${run.stderr}`)))
		return [`[${name}] tsc did not run: ${run.error?.message
			?? run.stderr.trim().split("\n")[0]}`];
	const text = `${run.stdout}${run.stderr}`;
	const errors = text.split("\n").filter((l) => /error TS/.test(l));

	return errors
		.filter((line) => belongs(line.split("(")[0], folder))
		.map((line) => `[${name}] ${line}`);
}

export function typecheck(folder: string | null): string[]
{
	return CONFIGS.flatMap((name) => run_config(name, folder));
}

if (import.meta.main)
{
	const bad = typecheck(folder_arg(process.argv));

	console.log(`== typecheck: ${bad.length} error(s)`);
	for (const line of bad.slice(0, 60))
		console.log(`   ${line}`);
	process.exit(bad.length ? 1 : 0);
}
