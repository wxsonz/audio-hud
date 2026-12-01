// Tests of server/config, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/config/index.ts";

test("B1 When PORT is unset, then port is 7787; when set", { todo: true }, () =>
{
	void folder;
});

test("B2 When the platform is win32, then data_dir is %L", { todo: true }, () =>
{
	void folder;
});

test("B3 When XDG_DATA_HOME, XDG_CONFIG_HOME or XDG_CACH", { todo: true }, () =>
{
	void folder;
});

test("B4 When EE_DB or EE_PRESETS is set, then it replac", { todo: true }, () =>
{
	void folder;
});

test("B5 player_name is org.mpris.MediaPlayer2.spotify.", { todo: true }, () =>
{
	void folder;
});
