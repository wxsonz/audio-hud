// Tests of server/kwin, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/kwin/index.ts";

test("B1 When KWin is not there (no answer to current),", { todo: true }, () =>
{
	void folder;
});

test("B2 When the HUD window is on another desktop or mi", { todo: true }, () =>
{
	void folder;
});

test("B3 When Simple Grid posts grid=1 for a screen, the", { todo: true }, () =>
{
	void folder;
});

test("B4 When the value did not change, then nothing is", { todo: true }, () =>
{
	void folder;
});

test("B5 When no client is connected, then no check runs", { todo: true }, () =>
{
	void folder;
});
