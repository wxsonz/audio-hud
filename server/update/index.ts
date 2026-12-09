// server/update: the update check (a newer release on GitHub, asked at most
// once a day while a page is connected). Contract: CONTRACT.md.
export type { t_update, t_update_deps, t_update_store } from "./update.ts";
export { update_start } from "./update.ts";
export { update_file_store, update_fetch_tag, update_read_version }
	from "./update_io.ts";
