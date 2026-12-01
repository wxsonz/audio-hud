// Tests of server/http, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/http/index.ts";

test("B1 When the Host header is not 127.0.0.1:PORT or l", { todo: true }, () =>
{
	void folder;
});

test("B2 When no route matches method and path, then 404", { todo: true }, () =>
{
	void folder;
});

test("B3 When a handler throws or rejects, then 500 if n", { todo: true }, () =>
{
	void folder;
});

test("B4 When a route path ends in /*, then it matches e", { todo: true }, () =>
{
	void folder;
});

test("B5 When a stream handler is registered, then it ge", { todo: true }, () =>
{
	void folder;
});

test("B6 When a client sends a malformed request, then i", { todo: true }, () =>
{
	void folder;
});
