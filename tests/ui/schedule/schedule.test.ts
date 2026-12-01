// Tests of ui/schedule, one per behaviour of its CONTRACT.md (PROOF-2).
// Each starts as todo: write the body and the full title, then drop `todo`.
import { test } from "node:test";
import * as folder from "../../../ui/schedule/index.ts";

test("B1 When nothing is dirty, no clock is running and", { todo: true }, () =>
{
	void folder;
});

test("B2 When mark(ids) is called, then a frame is reque", { todo: true }, () =>
{
	void folder;
});

test("B3 When the window is hidden (visible() false), th", { todo: true }, () =>
{
	void folder;
});

test("B4 When set_on_screen(false) is called, then no fr", { todo: true }, () =>
{
	void folder;
});

test("B5 When the pointer moves or the window gets focus", { todo: true }, () =>
{
	void folder;
});

test("B6 While clocks() returns ids (beat grid, bar play", { todo: true }, () =>
{
	void folder;
});

test("B7 Drawers that are not shown (not in shown()) are", { todo: true }, () =>
{
	void folder;
});

test("B8 A full redraw of everything happens when mark_a", { todo: true }, () =>
{
	void folder;
});
