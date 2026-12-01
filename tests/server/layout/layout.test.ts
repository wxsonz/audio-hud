// Tests of server/layout, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/layout/index.ts";

test("B1 When no file exists or it is not JSON, then GET", { todo: true }, () =>
{
	void folder;
});

test("B2 When PUT carries JSON with a layouts array, the", { todo: true }, () =>
{
	void folder;
});

test("B3 When PUT carries anything else, then 400 {ok:fa", { todo: true }, () =>
{
	void folder;
});

test("B4 When the write fails, then 500 {ok:false}.", { todo: true }, () =>
{
	void folder;
});

test("B5 When a write is interrupted, then the old file", { todo: true }, () =>
{
	void folder;
});
