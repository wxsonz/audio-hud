// Shared helpers of the check scripts: list files, group them by folder,
// blank out comments and strings, print findings per folder (PROOF-4).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
const CODE_DIRS = ["server", "ui", "dsp", "shared", "lib", "tools", "tests"];

export type t_finding =
{
	rule: string;
	file: string;
	line: number;
	text: string;
};

/* the folder a file belongs to: server/chain, ui/format, shared, ... */
export function folder_of(path: string): string
{
	/* 1. tests belong to the folder they test, or to golden / support */
	const parts = path.split("/");

	if (parts[0] === "tests")
	{
		const kind = parts[1] ?? "";

		if (kind === "golden" || kind === "support")
			return `tests/${kind}`;
		if (parts.length <= 3)
			return kind;
		return folder_of(parts.slice(1).join("/"));
	}
	if (parts[0] === "server" || parts[0] === "ui" || parts[0] === "dsp")
		return parts.length <= 2 ? parts[0] : `${parts[0]}/${parts[1]}`;
	return parts[0] ?? "";
}

/* does `path` belong to `folder` (or to a folder below it)? */
export function belongs(path: string, folder: string | null): boolean
{
	if (!folder)
		return true;
	const own = folder_of(path);

	return own === folder || own.startsWith(`${folder}/`);
}

function walk(dir: string, out: string[]): void
{
	for (const name of readdirSync(join(ROOT, dir)))
	{
		const rel = `${dir}/${name}`;

		if (name === "node_modules" || name === "data")
			continue;
		if (statSync(join(ROOT, rel)).isDirectory())
			walk(rel, out);
		else if (name.endsWith(".ts"))
			out.push(rel);
	}
}

/* every .ts file of the new code, sorted, optionally of one folder */
export function list_files(folder: string | null): string[]
{
	/* 1. walk each code dir that exists */
	const out: string[] = [];

	for (const dir of CODE_DIRS)
	{
		try
		{
			walk(dir, out);
		}
		catch
		{
			/* a folder that does not exist yet */
		}
	}
	return out.sort().filter((f) => belongs(f, folder));
}

export function read_text(path: string): string
{
	return readFileSync(join(ROOT, path), "utf8");
}

export function rel(path: string): string
{
	return relative(ROOT, path).split("\\").join("/");
}

/*
 * Replace comments and the inside of strings by spaces, keeping every
 * newline and column, so regexes can look at code only.
 */
export function strip_code(text: string): string
{
	/* 1. walk the text once: comments and string contents become spaces */
	let out = "";
	let i = 0;
	const blank = (c: string): string => (c === "\n" ? "\n" : " ");
	const templates: number[] = [];

	while (i < text.length)
	{
		const c = text[i];
		const next = text[i + 1];

		if (c === "/" && next === "/")
		{
			while (i < text.length && text[i] !== "\n")
				out += blank(text[i++]);
		}
		else if (c === "/" && next === "*")
		{
			out += "  ";
			i += 2;
			while (i < text.length && !(text[i] === "*" && text[i + 1] === "/"))
				out += blank(text[i++]);
			out += "  ";
			i += 2;
		}
		else if (c === "\"" || c === "'")
		{
			out += c;
			i++;
			while (i < text.length && text[i] !== c && text[i] !== "\n")
			{
				const skip = text[i] === "\\";

				out += " ";
				i++;
				if (skip && i < text.length)
					out += blank(text[i++]);
			}
			/* an unclosed quote (one inside a regex literal) ends at the
			   line: keep the newline for the main loop, don't eat it */
			if (i < text.length && text[i] === c)
			{
				out += c;
				i++;
			}
		}
		else if (c === "`")
		{
			out += c;
			i++;
			while (i < text.length && text[i] !== "`")
			{
				if (text[i] === "$" && text[i + 1] === "{")
				{
					templates.push(out.length);
					out += "${";
					i += 2;
					let depth = 1;

					while (i < text.length && depth > 0)
					{
						if (text[i] === "{")
							depth++;
						if (text[i] === "}")
							depth--;
						out += depth > 0 ? text[i] : "}";
						i++;
					}
				}
				else
				{
					const skip = text[i] === "\\";

					out += blank(text[i]);
					i++;
					if (skip && i < text.length)
						out += blank(text[i++]);
				}
			}
			out += c;
			i++;
		}
		else
		{
			out += c;
			i++;
		}
	}
	return out;
}

/* print findings grouped by folder, then a table; returns how many there are */
export function report(title: string, findings: t_finding[]): number
{
	/* 1. group by folder, then print each group */
	const groups = new Map<string, t_finding[]>();

	for (const f of findings)
	{
		const key = folder_of(f.file);

		groups.set(key, [...(groups.get(key) ?? []), f]);
	}
	console.log(`== ${title}: ${findings.length} finding(s)`);
	for (const [key, list] of [...groups].sort())
	{
		console.log(`-- ${key}: ${list.length}`);
		for (const f of list.slice(0, 40))
			console.log(`   ${f.file}:${f.line} [${f.rule}] ${f.text}`);
		if (list.length > 40)
			console.log(`   ... ${list.length - 40} more (--folder ${key})`);
	}
	return findings.length;
}

/* read `--folder <path>` from the command line, or null for everything */
export function folder_arg(argv: string[]): string | null
{
	const at = argv.indexOf("--folder");

	return at >= 0 ? (argv[at + 1] ?? null) : null;
}
