// Tests of ui/update, one per behaviour of its CONTRACT.md (PROOF-2).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as folder from "../../../ui/update/index.ts";

/* a store kept in a map: the page's store has the same two calls */
function memory_store(): { get: (k: string) => string | null;
	set: (k: string, v: string) => void; map: Map<string, string> }
{
	const map = new Map<string, string>();

	return {
		map,
		get: (k) => map.get(k) ?? null,
		set: (k, v) =>
		{
			map.set(k, v);
		},
	};
}

const EVENT = '{"version":"1.2.0","url":"https://example.test/releases"}';

test("B1 update_info_of reads {version, url}; anything else, bad JSON too, "
	+ "is null", () =>
{
	assert.deepEqual(folder.update_info_of(EVENT),
		{ version: "1.2.0", url: "https://example.test/releases" });
	assert.equal(folder.update_info_of('{"version":1}'), null);
	assert.equal(folder.update_info_of("[]"), null);
	assert.equal(folder.update_info_of("{nope"), null);
});

test("B2 update_note_html is the dim link to the releases page in a new tab, "
	+ "escaped; empty when off or with no info", () =>
{
	const html = folder.update_note_html(
		{ version: "1.2.0", url: "https://example.test/r?a=1&b=2" }, true);
	assert.equal(html,
		'<a class="upd" href="https://example.test/r?a=1&#38;b=2"'
		+ ' target="_blank" rel="noopener">update v1.2.0</a>');
	assert.equal(folder.update_note_html(
		{ version: "1.2.0", url: "u" }, false), "");
	assert.equal(folder.update_note_html(null, true), "");
});

test("B3 When no setting is stored, then the check is on; set_enabled stores "
	+ "0 or 1", () =>
{
	const store = memory_store();
	const ui = folder.update_create(store);

	assert.equal(ui.enabled(), true);
	ui.set_enabled(false);
	assert.equal(store.map.get(folder.UPDATE_KEY), "0");
	assert.equal(ui.enabled(), false);
	ui.set_enabled(true);
	assert.equal(store.map.get(folder.UPDATE_KEY), "1");
});

test("B4 When an update event arrives, then note shows the link while the "
	+ "setting is on, and nothing once it is off", () =>
{
	const store = memory_store();
	const ui = folder.update_create(store);

	assert.equal(ui.note(), "");
	ui.on_event(EVENT);
	assert.match(ui.note(), /<a class="upd" href="https:\/\/example\.test/);
	ui.set_enabled(false);
	assert.equal(ui.note(), "");
});

test("B5 The first boot id is the page's server; a different one asks for a "
	+ "reload; the same again or junk does not", () =>
{
	const u = folder.update_create({ get: () => null, set: () => undefined });

	assert.equal(u.on_boot("nope"), false);
	assert.equal(u.on_boot('{"id":"a"}'), false);
	assert.equal(u.on_boot('{"id":"a"}'), false);
	assert.equal(u.on_boot('{"id":7}'), false);
	assert.equal(u.on_boot('{"id":"b"}'), true);
});
