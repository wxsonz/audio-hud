// server/config: the environment turned into paths and settings, once.
// Moved from server.ts lines 12-16, 44, 53, 209-210. Contract: CONTRACT.md.

export type t_config =
{
	port: number;
	is_windows: boolean;
	repo_dir: string;
	data_dir: string;
	conf_dir: string;
	cache_dir: string;
	ee_db: string;
	ee_presets: string;
	hudcap_path: string;
	player_name: string;
};

export function config_read(
	env: Record<string, string | undefined>, platform: string, home: string,
	repo_dir: string): t_config
{
	throw new Error("not built yet");
}
