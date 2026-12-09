# CONTRACT: server/config/

## Job
Turn the process environment into the server's paths and settings, once, so no other folder reads `process.env`.

## Owns
- `config.ts`

## Publishes (others may use this, and only this)
- `config_read(env, platform, home, repo_dir) -> t_config`: pure; `env` is `process.env`, `platform` is `process.platform`
- type `t_config`: `{ port, is_windows, repo_dir, data_dir, conf_dir, cache_dir, ee_db, ee_presets, hudcap_path, player_name, update_check }`

## Uses
- nothing

## Behaviours (one test each, tests/server/config/)
- **B1** When `PORT` is unset, then `port` is 7787; when set to a number, then that number.
- **B2** When the platform is win32, then `data_dir` is `%LOCALAPPDATA%\audio-hud`, `conf_dir` is `%APPDATA%\audio-hud` and `hudcap_path` is `<repo>\win\hudcap.exe`.
- **B3** When `XDG_DATA_HOME`, `XDG_CONFIG_HOME` or `XDG_CACHE_HOME` is set (non-empty), then it replaces `<home>/.local/share`, `<home>/.config`, `<home>/.cache`.
- **B4** When `EE_DB` or `EE_PRESETS` is set, then it replaces the Easy Effects default under `<home>`.
- **B5** `player_name` is `org.mpris.MediaPlayer2.spotify`: the Spotify bus name that `server/mpris` prefers and falls back to (any other player is found from the bus).
- **B6** When `AUDIO_HUD_NO_UPDATE_CHECK` is `1`, then `update_check` is false; otherwise (unset or any other value) true.

## Rules here
- Pure: reads nothing from the machine. Only `server/main.ts` passes `process.env` in.

## Done when
- `npm run check:folder server/config` passes.
