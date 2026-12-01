// npm run check:folder <folder>: the gate of one work card. Typecheck,
// architecture, the folder's tests, sizes and style, restricted to the folder.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, list_files, report } from "./check_core.ts";
import { arch_check } from "./arch.ts";
import { sizes_check } from "./sizes.ts";
import { style_check } from "./style.ts";
import { typecheck } from "./typecheck.ts";

type t_result = [string, boolean];

function indent(lines: string[]): string
{
	return lines.map((l) => `   ${l}`).join("\n");
}

/* the tests of the folder, run as a child so their output stays readable */
function run_tests(folder: string): t_result
{
	const dir = `tests/${folder}`;

	if (!existsSync(join(ROOT, dir)))
		return ["tests (none found: write them)", false];
	const args = ["--test", "--test-reporter=spec", `${dir}/`];
	const opts = { cwd: ROOT, encoding: "utf8" } as const;
	const run = spawnSync(process.execPath, args, opts);
	const text = `${run.stdout}${run.stderr}`;

	console.log(text.split("\n").slice(-14).join("\n"));
	return ["tests", run.status === 0];
}

function main(folder: string): number
{
	/* 1. typecheck, architecture, tests */
	const results: t_result[] = [];
	const type_errors = typecheck(folder);

	console.log(`== typecheck: ${type_errors.length} error(s)`);
	type_errors.slice(0, 40).forEach((l) => console.log(`   ${l}`));
	results.push(["typecheck", type_errors.length === 0]);
	results.push(["arch", report("arch", arch_check(folder)) === 0]);
	results.push(run_tests(folder));
	/* 2. sizes and style */
	const files = list_files(folder);
	const waived: string[] = [];
	const size_found = files.flatMap((f) => sizes_check(f).fails);
	const style_found = files.flatMap((f) => style_check(f, waived));
	const sizes = report("sizes", size_found);
	const style = report("style", style_found);

	if (waived.length)
		console.log(`waived (style-ok): ${waived.length}\n${indent(waived)}`);
	results.push(["sizes", sizes === 0], ["style", style === 0]);
	/* 3. the verdict */
	console.log(`\n== check:folder ${folder}`);
	for (const [name, ok] of results)
		console.log(`   ${ok ? "pass" : "FAIL"}  ${name}`);
	return results.every(([, ok]) => ok) ? 0 : 1;
}

const folder = process.argv[2] ?? "";

if (!folder)
{
	console.log("usage: npm run check:folder <folder>   e.g. ui/format");
	process.exit(2);
}
process.exit(main(folder));
