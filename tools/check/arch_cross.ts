// Import rules (SHAPE-3): folders meet only through their index.ts, and the
// layers stay apart (pure core, browser, server).
import { existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { ROOT, folder_of, read_text } from "./check_core.ts";
import type { t_finding } from "./check_core.ts";

const PURE_DIRS = ["dsp", "shared", "lib"];
const UI_CONTEXT = "shared/ui_context.ts";
/* the page's wiring file has no index.ts: only its own test may import it */
const WIRING_TESTS: Record<string, string> =
{
	"ui/main": "ui/main.ts", "tui/main": "tui/main.ts",
};
const IMPORT_RE = /(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g;

/* every relative or node: import of a file, with its line number */
function imports_of(file: string): { spec: string; line: number }[]
{
	const out: { spec: string; line: number }[] = [];

	read_text(file).split("\n").forEach((text, i) =>
	{
		if (/^\s*(\/\/|\*|\/\*)/.test(text) || text.includes("transitional"))
			return;
		const found = text.matchAll(IMPORT_RE);

		for (const m of found)
			out.push({ spec: m[1], line: i + 1 });
	});
	return out;
}

/* the folder dir of a path: server/chain, ui/format, shared, tests */
function top_of(path: string): string
{
	const p = path.split("/");

	if (p[0] === "tests")
		return "tests";
	if (["server", "ui", "tui", "dsp"].includes(p[0]))
		return p.length <= 2 ? p[0] : `${p[0]}/${p[1]}`;
	return p[0];
}

function layer_problem(own: string, there: string, target: string): string
{
	/* 1. which layer is importing */
	const is_ui = own.startsWith("ui");
	const is_server = own.startsWith("server");

	const is_tui = own.startsWith("tui");
	const low = there.startsWith("server") || there === "tools";

	if (is_ui && (low || there.startsWith("tui")))
		return `ui imports ${there}`;
	if (is_tui && low)
		return `tui imports ${there}`;
	if (is_server && /^(ui|tui|dsp)/.test(there))
		return `server imports ${there}`;
	if (PURE_DIRS.includes(own) && !PURE_DIRS.includes(there))
		return `${own} (pure) imports ${there}`;
	if (own === "shared" && there !== "shared")
		return "shared imports another folder";
	if (target === UI_CONTEXT && !/^t?ui/.test(own) && own !== "tests")
		return "shared/ui_context.ts is DOM-typed: ui only";
	return "";
}

export function cross_check(file: string): t_finding[]
{
	const out: t_finding[] = [];
	const own = top_of(file);
	const in_tests = file.startsWith("tests/");
	const support = /^tests\/(golden|support)\//.test(file);
	const exempt = file.startsWith("tools/") || support;
	const add = (line: number, text: string): void =>
	{
		out.push({ rule: "SHAPE-3 no_cross", file, line, text });
	};

	for (const { spec, line } of imports_of(file))
	{
		/* 1. node: modules */
		if (spec.startsWith("node:"))
		{
			if (own.startsWith("ui") || PURE_DIRS.includes(own))
				add(line, `${spec} in a browser or pure folder`);
			if (own.startsWith("tui") && file !== "tui/main.ts")
				add(line, `${spec}: only tui/main.ts takes Node's world`);
			const spawns = spec === "node:child_process";

			if (spawns && own !== "server/exec" && !exempt && !in_tests)
				add(line, "only server/exec starts programs");
			continue;
		}
		if (!spec.startsWith("."))
			continue;
		/* 2. relative imports */
		const joined = normalize(join(dirname(file), spec));
		const target = joined.split("\\").join("/");
		const there = top_of(target);
		const is_index = target.endsWith("/index.ts") || target === UI_CONTEXT;
		const tested = folder_of(file).split("/").slice(0, 2).join("/");

		if (there === own || exempt || !existsSync(join(ROOT, target)))
			continue;
		if (in_tests && there === tested)
			continue;
		if (WIRING_TESTS[tested] === target)
			continue;
		if (!is_index)
			add(line, `imports ${target}: only a folder's index.ts is public`);
		const problem = in_tests ? "" : layer_problem(own, there, target);

		if (problem)
			add(line, problem);
	}
	return out;
}
