// Architecture checks (PROOF-4): contract_doc, no_cross, no_world, no_static,
// fields_doc, no_todo_tests. `--folder <path>` limits them to one folder.
import { folder_arg, list_files, report } from "./check_core.ts";
import type { t_finding } from "./check_core.ts";
import { cross_check } from "./arch_cross.ts";
import { docs_check, fields_check, todo_check } from "./arch_docs.ts";
import { static_check, world_check } from "./arch_world.ts";

export function arch_check(folder: string | null): t_finding[]
{
	const files = list_files(folder);
	const per_file = files.flatMap((f) => [
		...cross_check(f), ...world_check(f), ...static_check(f),
		...todo_check(f),
	]);

	return [...docs_check(folder), ...fields_check(folder), ...per_file];
}

if (import.meta.main)
	process.exit(report("arch", arch_check(folder_arg(process.argv))) ? 1 : 0);
