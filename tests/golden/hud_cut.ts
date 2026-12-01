// Cut named top-level declarations out of the old hud.ts and evaluate them.
// hud.ts cannot be imported (it draws on load), so TODAY the ui goldens run
// helpers cut out of its source. Each ui folder's subject_ui_*.ts says which
// names it owns; when the folder is built, that subject file imports from the
// folder's index.ts instead and this helper is no longer used by it.
// Deleted by the integration card together with hud.ts.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const HUD_SOURCE = `${import.meta.dirname}/../../hud.ts`;

/* the source text of the top-level declaration that starts with `name` */
function cut_out(lines: string[], name: string): string
{
	const start = lines.findIndex((l) =>
		l.startsWith(`function ${name}(`) || l.startsWith(`const ${name} `)
		|| l.startsWith(`const ${name}:`));

	if (start < 0)
		throw new Error(`hud.ts: no top-level ${name}`);
	let end = start + 1;

	while (end < lines.length && /^[ \t}\])]/.test(lines[end]))
		end++;
	return lines.slice(start, end).join("\n");
}

/*
 * names:   top-level names to cut out, in dependency order
 * returns: names to hand back
 * given:   values the cut-out code expects from outside (stubs, helpers)
 * first_line_of: a name whose declaration line is wanted verbatim (a
 *                `const A = 1, B = 2` line that declares several names)
 */
export function load_hud_names(
	names: string[], returns: string[], given: Record<string, unknown>):
	Record<string, unknown>
{
	const lines = readFileSync(HUD_SOURCE, "utf8").split("\n");
	const parts = names.map((n) => cut_out(lines, n));
	/* strip first: a top-level `return` is not valid TypeScript */
	const code = `${stripTypeScriptTypes(parts.join("\n"))}\n`
		+ `return { ${returns.join(", ")} };`;
	const make = new Function(...Object.keys(given), code);

	return make(...Object.values(given)) as Record<string, unknown>;
}
