// server/exec: run or watch an external program; the only place that spawns.
// Contract: CONTRACT.md. The code lives in exec.ts.
export type { t_exec, t_watch_spec } from "./exec.ts";
export { exec_create, exec_watch } from "./exec.ts";
