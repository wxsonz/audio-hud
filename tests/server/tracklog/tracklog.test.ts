// Tests of server/tracklog, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/tracklog/index.ts";

test("B1 When append gets a record whose summary has a s", { todo: true }, () =>
{
	void folder;
});

test("B2 When the summary lacks trackid, is not an objec", { todo: true }, () =>
{
	void folder;
});

test("B3 When the same track was played twice, then /tra", { todo: true }, () =>
{
	void folder;
});

test("B4 When the id is unknown or missing, then {plays:", { todo: true }, () =>
{
	void folder;
});

test("B5 /library has, per LIBRARY_FIELDS name, the sort", { todo: true }, () =>
{
	void folder;
});

test("B6 When the index file is deleted or older than th", { todo: true }, () =>
{
	void folder;
});

test("B7 When <data_dir>/tracks.db exists and plays/ has", { todo: true }, () =>
{
	void folder;
});

test("B8 When a play file is not valid JSON, then it is", { todo: true }, () =>
{
	void folder;
});
