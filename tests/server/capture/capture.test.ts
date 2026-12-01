// Tests of server/capture, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../server/capture/index.ts";

test("B1 When tap=track, then the target is easyeffects_", { todo: true }, () =>
{
	void folder;
});

test("B2 When tap=heard, then there is no --target, so i", { todo: true }, () =>
{
	void folder;
});

test("B3 When tap is another name, then that sink is the", { todo: true }, () =>
{
	void folder;
});

test("B4 --latency is always the graph's default quantum", { todo: true }, () =>
{
	void folder;
});

test("B5 The answer carries x-tap, x-sink, x-sink-desc (", { todo: true }, () =>
{
	void folder;
});

test("B6 When the client goes away or pw-record exits, t", { todo: true }, () =>
{
	void folder;
});

test("B7 When tap=apps, then the capture node is audio-h", { todo: true }, () =>
{
	void folder;
});

test("B8 When pw-record cannot start, then 500.", { todo: true }, () =>
{
	void folder;
});
