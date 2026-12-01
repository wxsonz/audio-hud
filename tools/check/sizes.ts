// Size check (CODE-2, TS-2): a file over 800 lines fails; the review flags
// (file 500 lines, function 60 lines) are printed as notes, never failures.
import { folder_arg, list_files, read_text } from "./check_core.ts";
import { report, strip_code } from "./check_core.ts";
import type { t_finding } from "./check_core.ts";

const FILE_FAIL = 800;
const FILE_FLAG = 500;
const FUNCTION_FLAG = 60;

export type t_sizes = { fails: t_finding[]; notes: t_finding[] };

export function sizes_check(file: string): t_sizes
{
	/* 1. the file as a whole */
	const text = read_text(file);
	const lines = text.split("\n");
	const code = strip_code(text).split("\n");
	const fails: t_finding[] = [];
	const notes: t_finding[] = [];
	const note = (line: number, what: string): void =>
	{
		notes.push({ rule: "CODE-2 flag", file, line, text: what });
	};

	if (lines.length > FILE_FAIL)
		fails.push({
			rule: "TS-2 file", file, line: 1,
			text: `${lines.length} lines: split it along its sections`,
		});
	else if (lines.length > FILE_FLAG)
		note(1, `${lines.length} lines: still one idea?`);
	/* 2. each top-level function */
	for (let i = 0; i < code.length; i++)
	{
		const m = /^(?:export )?(?:async )?function\s+(\w+)/.exec(code[i]);

		if (!m)
			continue;
		let end = i + 1;

		while (end < code.length && !/^\}/.test(code[end]))
			end++;
		if (end - i > FUNCTION_FLAG)
			note(i + 1, `${m[1]} is ${end - i} lines: still one idea?`);
	}
	return { fails, notes };
}

if (import.meta.main)
{
	const folder = folder_arg(process.argv);
	const results = list_files(folder).map((f) => sizes_check(f));
	const count = report("sizes", results.flatMap((r) => r.fails));
	const notes = results.flatMap((r) => r.notes);

	console.log(`review flags (not failures): ${notes.length}`);
	for (const n of notes.slice(0, 12))
		console.log(`   ${n.file}:${n.line} ${n.text}`);
	process.exit(count ? 1 : 0);
}
