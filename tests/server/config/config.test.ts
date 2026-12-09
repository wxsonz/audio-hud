// Tests of server/config, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { config_read } from "../../../server/config/index.ts";

const HOME = "/home/u";
const REPO = "/repo/audio-hud";

test("B1 When PORT is unset, then port is 7787; "
	+ "when set to a number, then that number", () =>
{
	assert.equal(config_read({}, "linux", HOME, REPO).port, 7787);
	assert.equal(config_read({ PORT: "9000" }, "linux", HOME, REPO).port, 9000);
});

test("B2 When the platform is win32, then data_dir is %LOCALAPPDATA%, "
	+ "conf_dir is %APPDATA% and hudcap_path is <repo>\\win\\hudcap.exe", () =>
{
	const env = { LOCALAPPDATA: "C:\\Local", APPDATA: "C:\\Roam" };
	const cfg = config_read(env, "win32", HOME, "C:\\repo");
	assert.equal(cfg.is_windows, true);
	assert.equal(cfg.data_dir, "C:\\Local\\audio-hud");
	assert.equal(cfg.conf_dir, "C:\\Roam\\audio-hud");
	assert.equal(cfg.hudcap_path, "C:\\repo\\win\\hudcap.exe");
});

test("B3 When XDG_DATA_HOME, XDG_CONFIG_HOME or XDG_CACHE_HOME is set "
	+ "(non-empty), then it replaces <home>/.local/share, <home>/.config, "
	+ "<home>/.cache", () =>
{
	const set = config_read({
		XDG_DATA_HOME: "/x/data",
		XDG_CONFIG_HOME: "/x/conf",
		XDG_CACHE_HOME: "/x/cache",
	}, "linux", HOME, REPO);
	assert.equal(set.data_dir, "/x/data/audio-hud");
	assert.equal(set.conf_dir, "/x/conf/audio-hud");
	assert.equal(set.cache_dir, "/x/cache");

	const unset = config_read({
		XDG_DATA_HOME: "",
		XDG_CACHE_HOME: "",
	}, "linux", HOME, REPO);
	assert.equal(unset.data_dir, "/home/u/.local/share/audio-hud");
	assert.equal(unset.conf_dir, "/home/u/.config/audio-hud");
	assert.equal(unset.cache_dir, "/home/u/.cache");
});

test("B4 When EE_DB or EE_PRESETS is set, then it replaces the "
	+ "Easy Effects default under <home>", () =>
{
	const set = config_read({
		EE_DB: "/e/db",
		EE_PRESETS: "/e/presets",
	}, "linux", HOME, REPO);
	assert.equal(set.ee_db, "/e/db");
	assert.equal(set.ee_presets, "/e/presets");

	const unset = config_read({}, "linux", HOME, REPO);
	assert.equal(unset.ee_db, "/home/u/.config/easyeffects/db");
	assert.equal(unset.ee_presets, "/home/u/.local/share/easyeffects/output");
});

test("B6 When AUDIO_HUD_NO_UPDATE_CHECK is 1, then update_check is false; "
	+ "otherwise true", () =>
{
	assert.equal(config_read({}, "linux", HOME, REPO).update_check, true);
	const off = { AUDIO_HUD_NO_UPDATE_CHECK: "1" };
	assert.equal(config_read(off, "linux", HOME, REPO).update_check, false);
	const other = { AUDIO_HUD_NO_UPDATE_CHECK: "0" };
	assert.equal(config_read(other, "linux", HOME, REPO).update_check, true);
});

test("B5 player_name is org.mpris.MediaPlayer2.spotify", () =>
{
	const cfg = config_read({}, "linux", HOME, REPO);
	assert.equal(cfg.player_name, "org.mpris.MediaPlayer2.spotify");
});
