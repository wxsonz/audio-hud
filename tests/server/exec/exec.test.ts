// Tests of server/exec, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/exec/index.ts";

test("B1 When the program is missing, then run resolves", { todo: true }, () =>
{
	void folder;
});

test("B2 When the program prints, then run resolves its", { todo: true }, () =>
{
	void folder;
});

test("B3 When the program runs longer than timeout_ms, t", { todo: true }, () =>
{
	void folder;
});

test("B4 When a watched program exits, then it is starte", { todo: true }, () =>
{
	void folder;
});

test("B5 When the stop function is called, then the chil", { todo: true }, () =>
{
	void folder;
});

test("B6 When env is given, then the child sees only tha", { todo: true }, () =>
{
	void folder;
});
