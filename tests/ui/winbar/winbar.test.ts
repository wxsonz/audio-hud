// Tests of ui/winbar, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../ui/winbar/index.ts";

test("B1 When /win answers 404 (Linux), then nothing is", { todo: true }, () =>
{
	void folder;
});

test("B2 When it answers 200, then app gets winui, POST", { todo: true }, () =>
{
	void folder;
});

test("B3 A failing request is ignored.", { todo: true }, () =>
{
	void folder;
});
