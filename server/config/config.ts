// The process environment turned into the server's paths and settings, once.
// Pure: the caller passes env, platform, home and repo dir in.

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
	/* false when AUDIO_HUD_NO_UPDATE_CHECK=1: the server never asks GitHub */
	update_check: boolean;
};

type t_env = Record<string, string | undefined>;

const DEFAULT_PORT = 7787;
const PLAYER_NAME = "org.mpris.MediaPlayer2.spotify";

export function config_read(
	env: t_env, platform: string, home: string,
	repo_dir: string): t_config
{
	/* 1. the platform picks the roots: Windows uses %LOCALAPPDATA% and
		%APPDATA%, the rest use XDG */
	const is_windows = platform === "win32";
	const data_dir = is_windows
		? `${env.LOCALAPPDATA}\\audio-hud`
		: `${env.XDG_DATA_HOME || `${home}/.local/share`}/audio-hud`;
	const conf_dir = is_windows
		? `${env.APPDATA}\\audio-hud`
		: `${env.XDG_CONFIG_HOME || `${home}/.config`}/audio-hud`;

	/* 2. cache root and Easy Effects paths: an env override wins over
		the default under home */
	const cache_dir = env.XDG_CACHE_HOME || `${home}/.cache`;
	const ee_db = env.EE_DB || `${home}/.config/easyeffects/db`;
	const ee_presets = env.EE_PRESETS
		|| `${home}/.local/share/easyeffects/output`;

	/* 3. the port, and the Windows capture helper in the repo */
	const port = Number(env.PORT ?? DEFAULT_PORT);
	const hudcap_path = `${repo_dir}\\win\\hudcap.exe`;

	return {
		port, is_windows, repo_dir, data_dir, conf_dir, cache_dir,
		ee_db, ee_presets, hudcap_path,
		player_name: PLAYER_NAME,
		update_check: env.AUDIO_HUD_NO_UPDATE_CHECK !== "1",
	};
}
