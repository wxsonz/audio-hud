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
		{ em: "-14 LUFS", nums: "<i>I</i> -14", level: 1 };

	folder.page_set_tile(t, view);
	assert.ok(f.log.length > 0, "the first write does reach the page");
	assert.equal(t.em.textContent, "-14 LUFS");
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
