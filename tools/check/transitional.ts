// What is still old or temporary. A warning during the migration; with
// --final (npm run check:final) every line is a failure.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, list_files, read_text } from "./check_core.ts";

const LEGACY = [
	"server.ts", "dsp.ts", "hud.ts", "worker.ts", "index.html", "test",
	"tsconfig.legacy_dom.json", "tests/golden/hud_cut.ts", "tools/probe.ts",
];
const SELF = "tools/check/transitional.ts";

export function transitional(): string[]
{
	/* 1. old files that must be gone */
	const present = LEGACY.filter((p) => existsSync(join(ROOT, p)));
	const left = present.map((p) => `old file still present: ${p}`);

	/* 2. markers and stubs inside new files */
	for (const f of list_files(null))
	{
		const text = read_text(f);

		if (/\bTRANSITIONAL\b/.test(text) && f !== SELF)
			left.push(`transitional marker: ${f}`);
		if (/not built yet/.test(text) && !f.startsWith("tools/"))
			left.push(`stub not built: ${f}`);
	}
	return left;
}

if (import.meta.main)
{
	const left = transitional();
	const final = process.argv.includes("--final");

	console.log(`== transitional: ${left.length} left`);
	left.slice(0, 80).forEach((l) => console.log(`   ${l}`));
	process.exit(final && left.length ? 1 : 0);
}
