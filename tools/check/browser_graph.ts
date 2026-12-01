// "build": the browser gets .ts files with their types stripped (decision 003),
// so the build check walks the import graph of the page and the worker and
// proves every file strips, every import resolves, and nothing leaks in.
import { existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { ROOT, read_text } from "./check_core.ts";

const ENTRIES = ["ui/main.ts", "ui/audio_clock/worker_entry.ts"];
const ALLOWED = ["ui/", "dsp/", "shared/", "lib/"];
const IMPORT_RE = /(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g;

export type t_graph = { modules: number; bytes: number; errors: string[] };

/* the files one file imports, and what is wrong with them */
function edges_of(file: string, text: string, errors: string[]): string[]
{
	/* 1. each import: node is banned, outside folders are banned */
	const next: string[] = [];

	for (const m of text.matchAll(IMPORT_RE))
	{
		if (m[1].startsWith("node:"))
			errors.push(`${file}: imports ${m[1]}`);
		if (!m[1].startsWith("."))
			continue;
		const joined = normalize(join(dirname(file), m[1]));
		const target = joined.split("\\").join("/");

		if (!ALLOWED.some((a) => target.startsWith(a)))
			errors.push(`${file}: imports ${target}: not a browser folder`);
		else if (!existsSync(join(ROOT, target)))
			errors.push(`${file}: ${m[1]} does not exist`);
		else
			next.push(target);
	}
	return next;
}

export function browser_graph(): t_graph
{
	/* 1. start from the entries that exist */
	const seen = new Set<string>();
	const errors: string[] = [];
	const todo = ENTRIES.filter((e) => existsSync(join(ROOT, e)));
	let bytes = 0;

	/* 2. visit every file once: strip it, follow its imports */
	while (todo.length)
	{
		const file = todo.pop() as string;

		if (seen.has(file))
			continue;
		seen.add(file);
		const text = read_text(file);

		bytes += text.length;
		try
		{
			stripTypeScriptTypes(text);
		}
		catch (e)
		{
			errors.push(`${file}: cannot strip: ${String(e).slice(0, 60)}`);
		}
		todo.push(...edges_of(file, text, errors));
	}
	return { modules: seen.size, bytes, errors };
}

if (import.meta.main)
{
	const r = browser_graph();
	const head = `${r.modules} browser modules, ${r.bytes} bytes`;

	console.log(`== build: ${head}, ${r.errors.length} error(s)`);
	for (const e of r.errors)
		console.log(`   ${e}`);
	process.exit(r.errors.length ? 1 : 0);
}
