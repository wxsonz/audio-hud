// Tests of ui/page, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as folder from "../../../ui/page/index.ts";
import type { t_tile_view } from "../../../shared/index.ts";
import { fake_page } from "./fake_doc.ts";

const ROOT = `${import.meta.dirname}/../../..`;
const INDEX_HTML = readFileSync(`${ROOT}/ui/page/index.html`, "utf8");

test(
	"B1 When page_dom runs on index.html, then every id in TILE_IDS has a " +
	"section, canvas, header em, numbers line and face element, and lines " +
	"holds the 4 lines of #main",
	() =>
{
	const f = fake_page(INDEX_HTML);
	const dom = folder.page_dom(f.doc);

	assert.deepEqual(Object.keys(dom.tiles), [...folder.TILE_IDS]);
	for (const id of folder.TILE_IDS)
	{
		const sec = f.by_id(`t-${id}`);
		const t = dom.tiles[id];

		assert.ok(sec, `section t-${id}`);
		assert.equal(t.sec, sec);
		assert.equal(t.cv, f.query(sec, "canvas"));
		assert.equal(t.em, f.query(sec, "h3 em"));
		assert.equal(t.nums, f.query(sec, ".nums"));
		assert.equal(t.face, f.query(sec, ".face"));
	}
	assert.equal(dom.spec, f.by_id("spec"));
	assert.equal(dom.ctx_menu, f.by_id("ctx"));
	assert.deepEqual(dom.lines, [0, 1, 2, 3].map((i) => f.by_id(`line${i}`)));
	for (const line of dom.lines)
		assert.equal((line as unknown as { parent: unknown }).parent,
			f.by_id("main"));
});

test(
	"B2 When a tile's view has not changed, then page_set_tile writes " +
	"nothing (no DOM mutation)",
	() =>
{
	const f = fake_page(INDEX_HTML);
	const t = folder.page_dom(f.doc).tiles.loud;
	const view: t_tile_view =
		{ em: ["-14 LUFS", "a < b"], nums: ["<i>I</i> -14", ""], level: 1 };

	folder.page_set_tile(t, view);
	assert.ok(f.log.length > 0, "the first write does reach the page");
	assert.equal(t.em.innerHTML,
		"<span>-14 LUFS</span><span>a &lt; b</span>", "text, a span a part");
	assert.equal(t.nums.innerHTML, "<span><i>I</i> -14</span>",
		"html as it is; an empty part is left out");
	assert.equal(t.sec.classList.contains("warn"), true);

	f.log.length = 0;
	folder.page_set_tile(t, view);
	assert.deepEqual(f.log, []);

	folder.page_set_tile(t, { ...view, level: 2 });
	assert.ok(f.log.length > 0, "a changed level is written");
});

test(
	"B3 index.html loads /ui/main.ts as a module and /ui/page/style.css; " +
	"nothing else",
	() =>
{
	const scripts = INDEX_HTML.match(/<script\b[^>]*>/gi) ?? [];
	const links = (INDEX_HTML.match(/<link\b[^>]*>/gi) ?? [])
		.filter((l) => /rel="stylesheet"/.test(l));

	assert.deepEqual(scripts, ['<script type="module" src="/ui/main.ts">']);
	assert.deepEqual(
		links,
		['<link rel="stylesheet" href="/ui/page/style.css">']);
	assert.equal(/<style\b/i.test(INDEX_HTML), false);
});

test(
	"B4 style.css equals the old <style> block of index.html (the same " +
	"rules, moved)",
	() =>
{
	/* the old index.html is gone: its <style> block is kept as a fixture */
	const block = readFileSync(`${ROOT}/tests/ui/page/old_style.css`, "utf8");
	const css = readFileSync(`${ROOT}/ui/page/style.css`, "utf8");
	/* comments may name their new folder; the rules must read the same */
	const rules = (text: string): string => text
		.replace(new RegExp("\\/\\*[\\s\\S]*?\\*\\/", "g"), " ")
		.replace(/\s+/g, " ")
		.trim();

	assert.equal(rules(css), rules(block));
	assert.equal(/hud\.ts/.test(css), false, "no comment still names hud.ts");
});

test("B5 When page_dom runs, then menu_btn is #menuBtn in #lane before "
	+ "#winctl, and empty is #empty in #main with empty_sub inside; "
	+ "page_set_on writes only when the class differs",
() =>
{
	const f = fake_page(INDEX_HTML);
	const dom = folder.page_dom(f.doc);
	const parent = (el: unknown) =>
		(el as { parent: unknown }).parent;
	const lane = f.by_id("lane") as unknown as { kids: unknown[] };

	assert.equal(dom.menu_btn, f.by_id("menuBtn"));
	assert.equal(parent(dom.menu_btn), f.by_id("lane"));
	assert.ok(lane.kids.indexOf(dom.menu_btn) < lane.kids.indexOf(
		f.by_id("winctl")), "the menu button sits left of the window buttons");
	assert.equal(dom.empty, f.by_id("empty"));
	assert.equal(parent(dom.empty), f.by_id("main"));
	assert.equal(dom.empty_sub, f.by_id("emptySub"));
	assert.equal(parent(dom.empty_sub), f.by_id("empty"));
	folder.page_set_on(dom.empty, true);
	assert.equal(dom.empty.classList.contains("on"), true);
	f.log.length = 0;
	folder.page_set_on(dom.empty, true);
	assert.deepEqual(f.log, []);
});

test("B6 index.html links the icon as /icon.svg; page_set_status writes its "
	+ "text and level only when they differ", () =>
{
	assert.match(INDEX_HTML, /<link rel="icon" href="\/icon\.svg">/);
	const f = fake_page(INDEX_HTML);
	const dom = folder.page_dom(f.doc);

	assert.equal(dom.lane_status, f.by_id("laneS"));
	folder.page_set_status(dom.lane_status, "no audio device", "bad");
	assert.equal(dom.lane_status.textContent, "no audio device");
	assert.equal(dom.lane_status.classList.contains("bad"), true);
	f.log.length = 0;
	folder.page_set_status(dom.lane_status, "no audio device", "bad");
	assert.deepEqual(f.log, []);
	folder.page_set_status(dom.lane_status, "", "");
	assert.equal(dom.lane_status.classList.contains("bad"), false);
	assert.equal(dom.lane_status.textContent, "");
});

/* the declarations of the rule whose selector list holds `selector`, as
 * one line ("" when there is none) */
function css_rule(css: string, selector: string): string
{
	/* 1. the rules without comments, each "selectors { declarations }" */
	const plain = css.replace(new RegExp("\\/\\*[\\s\\S]*?\\*\\/", "g"), " ");
	const rules = plain.matchAll(/([^{}]+)\{([^{}]*)\}/g);

	/* 2. the first one that names the selector */
	for (const m of rules)
	{
		const names = m[1].split(",").map((s) => s.replace(/\s+/g, " ").trim());

		if (names.includes(selector))
			return m[2].replace(/\s+/g, " ").trim();
	}
	return "";
}

test("B7 style.css shows each part whole or not at all", () =>
{
	const css = readFileSync(`${ROOT}/ui/page/style.css`, "utf8");

	/* 1. both boxes wrap and hide the second line */
	for (const box of [".tile h3 em", ".nums"])
	{
		const rule = css_rule(css, box);

		for (const decl of ["display: flex;", "flex-wrap: wrap;",
			"height: 1.4em;", "overflow: hidden;"])
			assert.ok(rule.includes(decl), `${box} has ${decl}`);
	}
	/* 2. a part never breaks inside */
	for (const span of [".tile h3 em span", ".nums span"])
		assert.match(css_rule(css, span), /white-space: pre;/, span);
	/* 3. the separator sits between parts, never before the first */
	for (const sep of [".tile h3 em span + span::before",
		".nums span + span::before"])
		assert.match(css_rule(css, sep), /content: "·";/, sep);
});

test("B8 style.css shows each part of the lane's two texts whole or not at "
	+ "all, the last ones dropped first", () =>
{
	const css = readFileSync(`${ROOT}/ui/page/style.css`, "utf8");

	/* 1. both boxes wrap one line high; #laneR hides as a .txt of #lane */
	for (const box of ["#lNums", "#lane #laneR"])
	{
		const rule = css_rule(css, box);

		for (const decl of ["display: flex;", "flex-wrap: wrap;",
			"height: 22px;"])
			assert.ok(rule.includes(decl), `${box} has ${decl}`);
	}
	assert.match(css_rule(css, "#lNums"), /overflow: hidden;/);
	assert.match(INDEX_HTML, /<div class="txt" id="laneR">/);
	assert.match(css_rule(css, "#lane .txt"), /overflow: hidden;/);
	/* 2. an empty first item lets even the first part go to the hidden line */
	for (const lead of ["#lNums::before", "#laneR::before"])
		assert.match(css_rule(css, lead), /content: "";/, lead);
	/* 3. a part never breaks inside; on the right "·" sits between parts */
	for (const span of ["#lNums > span", "#laneR > span"])
		assert.match(css_rule(css, span), /white-space: pre;/, span);
	assert.match(css_rule(css, "#laneR > span + span::before"),
		/content: "·";/);
});
