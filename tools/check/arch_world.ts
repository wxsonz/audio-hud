// The world stays at the edge (SHAPE-5, CODE-5, CODE-11): no clock, console,
// environment or DOM inside logic; no module-level mutable state.
import { read_text, strip_code } from "./check_core.ts";
import type { t_finding } from "./check_core.ts";

type t_ban = readonly [RegExp, string];

const PURE_BANS: readonly t_ban[] = [
	[/\bconsole\./, "console"],
	[/\bDate\.now\b|\bnew Date\b/, "clock"],
	[/\bperformance\./, "performance"],
	[/\bMath\.random\b/, "random"],
	[/\bprocess\./, "process"],
	[/\bdocument\b|\bwindow\b|\bself\./, "DOM or worker global"],
	[/\bfetch\s*\(/, "fetch"],
	[/\blocalStorage\b/, "localStorage"],
	[/\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/, "timer"],
];
const UI_BANS: readonly t_ban[] = [
	[/\bdocument\b|\bwindow\b|\blocalStorage\b/, "global DOM"],
	[/\bperformance\.now\b|\bDate\.now\b|\bMath\.random\b/, "clock or random"],
	[/\bconsole\./, "console"],
];
/* the terminal front end (decision 016): like the page, and Node's own
 * world (process, its streams) only in tui/main.ts */
const TUI_BANS: readonly t_ban[] = [
	...UI_BANS,
	[/\bprocess\./, "process: only tui/main.ts"],
	[/\bfetch\s*\(/, "fetch: only tui/main.ts"],
	[/\bsetTimeout\b|\bsetInterval\b/, "timer: only tui/main.ts"],
];
const SERVER_BANS: readonly t_ban[] = [
	[/\bprocess\.env\b/, "process.env: only server/main.ts reads it"],
	[/\bconsole\./, "console: only server/main.ts prints"],
];

function bans_for(file: string): readonly t_ban[]
{
	const area = file.split("/")[0];

	if (["dsp", "shared", "lib"].includes(area))
		return PURE_BANS;
	const edge = file === "ui/main.ts" || file.endsWith("worker_entry.ts");

	if (area === "ui" && !edge)
		return UI_BANS;
	if (area === "tui" && file !== "tui/main.ts")
		return TUI_BANS;
	if (area === "server" && file !== "server/main.ts")
		return SERVER_BANS;
	return [];
}

export function world_check(file: string): t_finding[]
{
	if (file.startsWith("tests/") || file.startsWith("tools/"))
		return [];
	/* 1. the bans of this file's layer */
	const out: t_finding[] = [];
	const bans = bans_for(file);

	/* 2. each code line against them */
	strip_code(read_text(file)).split("\n").forEach((text, i) =>
	{
		for (const [re, what] of bans)
		{
			if (!re.test(text))
				continue;
			out.push({
				rule: "SHAPE-5 no_world", file, line: i + 1,
				text: `${what}: pass it in`,
			});
		}
	});
	return out;
}

const EMPTY = /new (Map|Set|WeakMap|Array)\b|\[\s*\]|\{\s*\}/.source;
const HEAD = "^(?:export )?const\\s+([a-z]\\w*)\\b[^=]*=\\s*";
const MUTABLE = new RegExp(`${HEAD}(${EMPTY})`);

export function static_check(file: string): t_finding[]
{
	if (file.startsWith("tests/") || file.startsWith("tools/"))
		return [];
	/* 1. a lower-case const holding an empty container is hidden state */
	const out: t_finding[] = [];

	strip_code(read_text(file)).split("\n").forEach((text, i) =>
	{
		const m = MUTABLE.exec(text);

		if (m)
			out.push({
				rule: "CODE-5 no_static", file, line: i + 1,
				text: `module-level mutable ${m[1]}: keep it in an object`,
			});
	});
	return out;
}
