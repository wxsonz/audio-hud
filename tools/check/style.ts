// Style check (CODE-10, CODE-3, TS-5, TS-8): Allman braces, tabs, 80 columns,
// snake_case, no nested ternary, no top-level let, steps, 4 parameters, no any.
// Waive one line with `// style-ok: <reason>`; waivers are counted and listed.
import { folder_arg, list_files, read_text } from "./check_core.ts";
import { report, strip_code } from "./check_core.ts";
import type { t_finding } from "./check_core.ts";

const MAX_COLS = 80;
const TAB_COLS = 4;
const STEP_LINES = 15;
const MAX_PARAMS = 4;
const WAIVER = /\/\/\s*style-ok:\s*(.+)$/;
const DECLARED = /\b(?:function|const|let|var)\s+([A-Za-z_$][\w$]*)/g;
const FUNCTION_HEAD = /^(?:export )?(?:async )?function\s+(\w+)/;

type t_add = (rule: string, at: number, text: string) => void;

function width(line: string): number
{
	let cols = 0;

	for (const c of line)
		cols += c === "\t" ? TAB_COLS : 1;
	return cols;
}

function camel(name: string): boolean
{
	return /[a-z0-9][A-Z]/.test(name) || /^[A-Z][a-z]/.test(name);
}

/* split `a: T, b: U<X, Y>` at the commas outside brackets */
function split_top(text: string): string[]
{
	/* 1. walk the text, cutting at top-level commas */
	const parts: string[] = [];
	let depth = 0;
	let cur = "";

	for (const c of text)
	{
		if ("([{<".includes(c))
			depth++;
		if (")]}>".includes(c) && !(c === ">" && cur.endsWith("=")))
			depth--;
		if (c === "," && depth === 0)
		{
			parts.push(cur);
			cur = "";
		}
		else
			cur += c;
	}
	return [...parts, cur].filter((p) => p.trim());
}

/* the parameters of the function whose head is on line i */
function params_of(lines: string[], i: number): string[]
{
	const text = lines.slice(i, i + 12).join(" ");
	const open = text.indexOf("(");
	let depth = 0;

	for (let k = open; k < text.length; k++)
	{
		depth += text[k] === "(" ? 1 : 0;
		depth -= text[k] === ")" ? 1 : 0;
		if (depth === 0)
			return split_top(text.slice(open + 1, k));
	}
	return [];
}

/* rules that look at one line */
function line_rules(raw: string, code: string, at: number, add: t_add): void
{
	/* 1. layout rules, then declaration rules */
	const brace_end = /(\)|=>|\belse|\btry|\bdo|\bfinally)\s*\{\s*$/;

	if (width(raw) > MAX_COLS)
		add("CODE-10 cols", at, `${width(raw)} columns`);
	if (/^ +\S/.test(raw) && !/^ \*/.test(raw))
		add("CODE-10 tabs", at, "indented with spaces");
	if (brace_end.test(code) && !/^\s*\{/.test(code))
		add("CODE-10 allman", at, "opening brace not on its own line");
	if (/^\s*\}\s*(else|catch|finally|while)\b/.test(code))
		add("CODE-10 allman", at, "closing brace shares its line");
	if (/^(export )?(let|var)\s/.test(code))
		add("CODE-5 global", at, "top-level let/var");
	if (/\bclass\s+\w+/.test(code))
		add("TS-8 class", at, "class: use a t_ type and functions");
	if (/(:|\bas\b|<|,)\s*any\b/.test(code))
		add("TS-5 any", at, "any");
	if (/@ts-(ignore|expect-error|nocheck)/.test(raw))
		add("TS-5 suppress", at, "a type error is suppressed");
	for (const m of code.matchAll(DECLARED))
	{
		if (camel(m[1]) && !/^[A-Z0-9_]+$/.test(m[1]))
			add("CODE-10 snake", at, `name ${m[1]} is not snake_case`);
	}
}

/* are two `?` of one statement nested? (a comma between them splits them) */
function is_nested(statement: string): boolean
{
	/* 1. the places of every ternary `?` */
	const marks = [...statement.matchAll(/\s\?\s/g)].map((m) => m.index ?? 0);

	for (let k = 1; k < marks.length; k++)
	{
		const between = statement.slice(marks[k - 1] + 1, marks[k]);
		let depth = 0;
		let split = false;

		for (const c of between)
		{
			depth += "([{".includes(c) ? 1 : 0;
			depth -= ")]}".includes(c) ? 1 : 0;
			split = split || (c === "," && depth === 0);
		}
		if (!split)
			return true;
	}
	return false;
}

/* a statement with a ternary inside a ternary */
function ternary_rules(code: string[], add: t_add): void
{
	let start = 0;
	let acc = "";

	for (let i = 0; i < code.length; i++)
	{
		acc += `${code[i]} `;
		if (!/[;{}]\s*$/.test(code[i]) && i < code.length - 1)
			continue;
		if (is_nested(acc))
			add("CODE-10 ternary", start, "nested ternary");
		acc = "";
		start = i + 1;
	}
}

/* top-level functions: at most 4 parameters, numbered steps when long */
function function_rules(raw: string[], code: string[], add: t_add): void
{
	/* 1. find each function and measure it */
	for (let i = 0; i < code.length; i++)
	{
		const m = FUNCTION_HEAD.exec(code[i]);

		if (!m)
			continue;
		const params = params_of(code, i);
		let end = i + 1;

		while (end < code.length && !/^\}/.test(code[end]))
			end++;
		const body = raw.slice(i, end + 1).join("\n");

		if (params.length > MAX_PARAMS)
			add("CODE-10 params", i, `${m[1]} has ${params.length} parameters`);
		if (end - i > STEP_LINES && !/(\/\*|\/\/)\s*\d+\./.test(body))
			add("CODE-3 steps", i, `${m[1]}: ${end - i} lines, no step`);
	}
}

export function style_check(file: string, waived: string[]): t_finding[]
{
	/* 1. the file as written, and as code only */
	const raw = read_text(file).split("\n");
	const code = strip_code(raw.join("\n")).split("\n");
	const out: t_finding[] = [];
	const add: t_add = (rule, at, text) =>
	{
		const why = WAIVER.exec(raw[at]);

		if (why)
			waived.push(`${file}:${at + 1} ${why[1]}`);
		else
			out.push({ rule, file, line: at + 1, text });
	};
	const base = file.split("/").pop() ?? "";

	/* 2. the file name, then every line, statement and function */
	if (!/^[a-z0-9_]+(\.test)?\.ts$/.test(base))
		add("CODE-10 name", 0, "file name is not snake_case");
	raw.forEach((line, i) => line_rules(line, code[i], i, add));
	ternary_rules(code, add);
	function_rules(raw, code, add);
	return out;
}

if (import.meta.main)
{
	const folder = folder_arg(process.argv);
	const waived: string[] = [];
	const findings = list_files(folder).flatMap((f) => style_check(f, waived));
	const count = report("style", findings);

	if (waived.length)
		console.log(`waived (style-ok): ${waived.length}`);
	for (const w of waived)
		console.log(`   ${w}`);
	process.exit(count ? 1 : 0);
}
