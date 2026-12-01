// Tests of server/assets, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/assets/index.ts";

test("B1 When / is asked, then 200, text/html; charset=u", { todo: true }, () =>
{
	void folder;
});

test("B2 When /ui/x/y.ts exists, then 200, text/javascri", { todo: true }, () =>
{
	void folder;
});

test("B3 When a .css file below ui/ is asked, then it is", { todo: true }, () =>
{
	void folder;
});

test("B4 When the path has .., a NUL, or ends in anythin", { todo: true }, () =>
{
	void folder;
});

test("B5 When the folder is not ui, dsp, shared or lib (", { todo: true }, () =>
{
	void folder;
});

test("B6 When a file is missing, then 404; when it canno", { todo: true }, () =>
{
	void folder;
});
