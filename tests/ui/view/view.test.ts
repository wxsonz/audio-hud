// Tests of ui/view, one per behaviour of its CONTRACT.md (PROOF-2).
// A fake store records every write so saving can be checked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { view_create, view_max_depth } from "../../../ui/view/index.ts";

type t_fake_store =
{
	get: (key: string) => string | null;
	set: (key: string, value: string) => void;
	data: Map<string, string>;
	writes: string[];
};

function fake_store(init: Record<string, string>): t_fake_store
{
	const data = new Map(Object.entries(init));
	const writes: string[] = [];

	return {
		data,
		writes,
		get: (key) => data.get(key) ?? null,
		set: (key, value) =>
		{
			data.set(key, value);
			writes.push(key);
		},
	};
}

test("B1 When the store holds nerd=2, then nerd_level() is 2, else 0..2", () =>
{
	assert.equal(view_create(fake_store({ nerd: "2" })).nerd_level(), 2);
	assert.equal(view_create(fake_store({ nerd: "1" })).nerd_level(), 1);
	assert.equal(view_create(fake_store({})).nerd_level(), 0);
	assert.equal(view_create(fake_store({ nerd: "abc" })).nerd_level(), 0);
	assert.equal(view_create(fake_store({ nerd: "9" })).nerd_level(), 2);
	assert.equal(view_create(fake_store({ nerd: "-3" })).nerd_level(), 0);
});

test("B2 When next_nerd_level() is called, then 0,1,2,0 and saved", () =>
{
	const st = fake_store({});
	const v = view_create(st);
	const seen: number[] = [];

	for (let i = 0; i < 3; i++)
	{
		v.next_nerd_level();
		seen.push(v.nerd_level());
		assert.equal(st.data.get("nerd"), String(v.nerd_level()));
	}
	assert.deepEqual(seen, [1, 2, 0]);
});

test("B3 When set_depth(id, d) is called, then d is limited", () =>
{
	const v = view_create(fake_store({}));

	assert.equal(view_max_depth("radar"), 0);
	assert.equal(view_max_depth("track"), 0);
	assert.equal(view_max_depth("chain"), 0);
	assert.equal(view_max_depth("tone"), 2);
	assert.equal(v.depth("tone"), 0);
	v.set_depth("tone", 1);
	assert.equal(v.depth("tone"), 1);
	v.set_depth("tone", 5);
	assert.equal(v.depth("tone"), 2);
	v.set_depth("tone", -1);
	assert.equal(v.depth("tone"), 0);
	v.set_depth("radar", 2);
	assert.equal(v.depth("radar"), 0);
	v.set_depth("tone", 2);
	v.set_depth("spec", 2);
	v.reset_depths();
	assert.equal(v.depth("tone"), 0);
	assert.equal(v.depth("spec"), 0);
});

test("B4 When toggle_tilt() is called, then tilt flips and is saved", () =>
{
	const st = fake_store({});
	const v = view_create(st);

	assert.equal(v.tilt(), true);
	v.toggle_tilt();
	assert.equal(v.tilt(), false);
	assert.equal(st.data.get("tilt"), "0");
	v.toggle_tilt();
	assert.equal(v.tilt(), true);
	assert.equal(st.data.get("tilt"), "1");
	assert.equal(view_create(fake_store({ tilt: "0" })).tilt(), false);
	assert.equal(view_create(fake_store({ tilt: "1" })).tilt(), true);
});

test("B5 When add_spec_gain_db(6) is called, then it is saved", () =>
{
	const st = fake_store({ gain: "-6", offset: "10" });
	const v = view_create(st);

	assert.equal(v.spec_gain_db(), -6);
	v.add_spec_gain_db(6);
	assert.equal(v.spec_gain_db(), 0);
	assert.equal(st.data.get("gain"), "0");
	v.add_spec_gain_db(6);
	assert.equal(v.spec_gain_db(), 6);
	assert.equal(st.data.get("gain"), "6");
	assert.equal(v.offset_ms(), 10);
	v.shift_offset_ms(-5);
	assert.equal(v.offset_ms(), 5);
	assert.equal(st.data.get("offset"), "5");
	assert.equal(view_create(fake_store({ gain: "x" })).spec_gain_db(), 0);
});

test("B6 paused, focus, help_on, fps start unset and are not saved", () =>
{
	const st = fake_store({});
	const v = view_create(st);

	assert.equal(v.paused(), false);
	assert.equal(v.focus(), -1);
	assert.equal(v.help_on(), false);
	assert.equal(v.fps(), 0);
	v.set_paused(true);
	v.set_focus(3);
	v.toggle_help();
	v.set_fps(58);
	assert.equal(v.paused(), true);
	assert.equal(v.focus(), 3);
	assert.equal(v.help_on(), true);
	assert.equal(v.fps(), 58);
	v.close_help();
	assert.equal(v.help_on(), false);
	v.set_depth("tone", 1);
	assert.deepEqual(st.writes, []);
});

test("B7 When mark_hint_seen() is called, then hint_seen() is true and the "
	+ "store holds hint=1; before, it is false",
() =>
{
	const data = new Map<string, string>();
	const view = view_create({
		get: (k) => data.get(k) ?? null,
		set: (k, v) => void data.set(k, v),
	});

	assert.equal(view.hint_seen(), false);
	view.mark_hint_seen();
	assert.equal(view.hint_seen(), true);
	assert.equal(data.get("hint"), "1");
});

test("B8 When set_tone_smooth(name) is called, then it is saved; a name "
	+ "not in TONE_SMOOTH reads as fast", () =>
{
	const st = fake_store({});
	const v = view_create(st);

	assert.equal(v.tone_smooth(), "fast");
	v.set_tone_smooth("off");
	assert.equal(v.tone_smooth(), "off");
	assert.equal(st.data.get("smooth"), "off");
	v.set_tone_smooth("warp");
	assert.equal(v.tone_smooth(), "fast");
	assert.equal(view_create(fake_store({ smooth: "off" })).tone_smooth(),
		"off");
	assert.equal(view_create(fake_store({ smooth: "medium" })).tone_smooth(),
		"fast");
});

test("B9 reload_look() reads tilt, gain, smoothing and alignment from the "
	+ "store again and writes nothing", () =>
{
	const st = fake_store({});
	const v = view_create(st);

	st.data.set("tilt", "0");
	st.data.set("gain", "12");
	st.data.set("smooth", "off");
	st.data.set("align", "on");
	v.reload_look();
	assert.equal(v.tilt(), false);
	assert.equal(v.spec_gain_db(), 12);
	assert.equal(v.tone_smooth(), "off");
	assert.equal(v.spec_align(), true);
	st.data.set("smooth", "warp");
	st.data.set("align", "yes");
	v.reload_look();
	assert.equal(v.tone_smooth(), "fast");
	assert.equal(v.spec_align(), false);
	assert.deepEqual(st.writes, []);
});

test("B10 When set_spec_align(on) is called, then it is saved as on or off; "
	+ "anything else stored reads as off", () =>
{
	const st = fake_store({});
	const v = view_create(st);

	assert.equal(v.spec_align(), false);
	v.set_spec_align(true);
	assert.equal(v.spec_align(), true);
	assert.equal(st.data.get("align"), "on");
	v.set_spec_align(false);
	assert.equal(v.spec_align(), false);
	assert.equal(st.data.get("align"), "off");
	assert.equal(view_create(fake_store({ align: "on" })).spec_align(), true);
	assert.equal(view_create(fake_store({ align: "1" })).spec_align(), false);
});

test("B11 When set_radar_map(on) is called, then it is saved as radar.map on "
	+ "or off; anything else stored, or none, reads as off; reload_look "
	+ "leaves it", () =>
{
	/* 1. off by default; each call saved under radar.map */
	const st = fake_store({});
	const v = view_create(st);

	assert.equal(v.radar_map(), false);
	v.set_radar_map(true);
	assert.equal(v.radar_map(), true);
	assert.equal(st.data.get("radar.map"), "on");
	v.set_radar_map(false);
	assert.equal(v.radar_map(), false);
	assert.equal(st.data.get("radar.map"), "off");
	/* 2. read from the store at start */
	assert.equal(view_create(fake_store({ "radar.map": "on" })).radar_map(),
		true);
	assert.equal(view_create(fake_store({ "radar.map": "1" })).radar_map(),
		false);
	/* 3. not a look key: another window's change is not read again */
	st.data.set("radar.map", "on");
	v.reload_look();
	assert.equal(v.radar_map(), false);
});
