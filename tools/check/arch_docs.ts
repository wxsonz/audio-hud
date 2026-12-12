// Documents that must exist and match the code: CONTRACT.md and index.ts per
// folder (SHAPE-2), the field table (FLOW-9), and no test left as todo.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, belongs, list_files, read_text } from "./check_core.ts";
import type { t_finding } from "./check_core.ts";

const CONTRACT_MAX_LINES = 80;
const AREAS = ["server", "ui", "tui", "dsp"];

function missing(file: string, text: string): t_finding
{
	return { rule: "SHAPE-2 contract_doc", file, line: 1, text };
}

/* every folder under server/, ui/, dsp/ has CONTRACT.md and index.ts */
export function docs_check(folder: string | null): t_finding[]
{
	const out: t_finding[] = [];
	const dirs: string[] = ["shared", "lib"];

	/* 1. the folders that exist */
	for (const area of AREAS)
	{
		if (!existsSync(join(ROOT, area)))
			continue;
		for (const name of readdirSync(join(ROOT, area)))
		{
			if (!name.includes("."))
				dirs.push(`${area}/${name}`);
		}
	}
	/* 2. what each one must hold */
	for (const dir of dirs.filter((d) => belongs(`${d}/x.ts`, folder)))
	{
		for (const need of ["CONTRACT.md", "index.ts"])
		{
			if (!existsSync(join(ROOT, dir, need)))
				out.push(missing(`${dir}/${need}`, `${dir} has no ${need}`));
		}
		if (!existsSync(join(ROOT, dir, "CONTRACT.md")))
			continue;
		const n = read_text(`${dir}/CONTRACT.md`).split("\n").length;

		if (n > CONTRACT_MAX_LINES)
			out.push(missing(`${dir}/CONTRACT.md`, `${n} lines: two jobs?`));
	}
	return out;
}

/* every exported t_ type of shared/ appears in shared/FIELDS.md */
export function fields_check(folder: string | null): t_finding[]
{
	if (!belongs("shared/x.ts", folder))
		return [];
	/* 1. the table, then every exported type of shared/ */
	const doc = read_text("shared/FIELDS.md");
	const out: t_finding[] = [];

	for (const file of list_files("shared"))
	{
		read_text(file).split("\n").forEach((text, i) =>
		{
			const m = /^export type (t_\w+)/.exec(text);

			if (m && !doc.includes(m[1]))
				out.push({
					rule: "FLOW-9 fields_doc", file, line: i + 1,
					text: `${m[1]} is not in shared/FIELDS.md`,
				});
		});
	}
	return out;
}

/* a test written from the skeleton must lose its `todo` */
export function todo_check(file: string): t_finding[]
{
	const is_test = file.startsWith("tests/") && file.endsWith(".test.ts");

	if (!is_test || file.startsWith("tests/golden"))
		return [];
	/* 1. one finding per todo test */
	const out: t_finding[] = [];

	read_text(file).split("\n").forEach((text, i) =>
	{
		if (/\{\s*todo\s*:/.test(text))
			out.push({
				rule: "PROOF-2 no_todo_tests", file, line: i + 1,
				text: "a test is still todo",
			});
	});
	return out;
}
