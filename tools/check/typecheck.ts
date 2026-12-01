// Run tsc once per runtime (node, dom, worker, and the legacy files until the
// integration card). One config for all gives duplicate identifiers.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, belongs, folder_arg } from "./check_core.ts";

const CONFIGS = ["node", "dom", "worker", "legacy_dom"];

/* tsc error lines of one config, as `[name] path(line,col): error ...` */
function run_config(name: string, folder: string | null): string[]
{
	const config = `tsconfig.${name}.json`;
	const tsc = join(ROOT, "node_modules", ".bin", "tsc");

	if (!existsSync(join(ROOT, config)))
		return [];
	const args = ["-p", config, "--pretty", "false"];
	const run = spawnSync(tsc, args, { cwd: ROOT, encoding: "utf8" });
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
