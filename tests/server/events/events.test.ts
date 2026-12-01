// Tests of server/events, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/events/index.ts";

test("B1 When a client connects, then it gets : hi, then", { todo: true }, () =>
{
	void folder;
});

test("B2 When publish is called, then every connected cl", { todo: true }, () =>
{
	void folder;
});

test("B3 When a client disconnects, then it is dropped a", { todo: true }, () =>
{
	void folder;
});

test("B4 When no client is connected, then no timer runs", { todo: true }, () =>
{
	void folder;
});

test("B5 When at least one client is connected, then a :", { todo: true }, () =>
{
	void folder;
});

test("B6 When writing to a client throws, then that clie", { todo: true }, () =>
{
	void folder;
});
