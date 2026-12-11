// Tests of theory_name_groove (dsp/theory B8-B11, B14): perturbed grooves,
// noise controls, scale, 12-step bars, hysteresis, the downbeat's stride. The
// suite is the lab's name.test.ts; the old naming got 85/165 and 51/60 on it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { theory_name_groove } from "../../../dsp/theory/index.ts";
import { GROOVES, loops_rng } from "../../support/necklace_loops.ts";

type t_case = { tag: string; expected: string; bands: number[][] };

function rot_arr(a: number[], r: number): number[]
{
	return a.map((_, i) => a[(i - r + a.length) % a.length]);
}

function hit_vec(hits: number[], steps = 16, amps?: number[]): number[]
{
	const a = new Array<number>(steps).fill(0);

	hits.forEach((h, i) =>
	{
		a[h] = amps ? amps[i] : 1;
	});
	return a;
}

function add_noise(
	a: number[], floor: number, amp: number, r: () => number): number[]
{
	return a.map((x) => Math.max(0, x + floor + r() * amp));
}

const FLAT = (): number[] => new Array<number>(16).fill(0.5);

/* the six degradations of one groove at one rotation */
function degraded(
	g: (typeof GROOVES)[number], rot: number, r: () => number): t_case[]
{
	/* 1. clean, uneven kick velocity, accent on the 2nd kick */
	const lo0 = hit_vec(g.kick), mid0 = hit_vec(g.snare);
	const hi0 = hit_vec(g.hat);
	const mk = (tag: string, lo: number[], mid: number[], hi: number[]) =>
		({
			tag, expected: g.name,
			bands: [lo, mid, hi].map((a) => rot_arr(a, rot)),
		});
	const vel = g.kick.map((_, i) => (i === 0 ? 1 : 0.45));
	const lo_u = hit_vec(g.kick, 16, vel);
	const lo_a = hit_vec(g.kick);

	if (g.kick.length > 1)
		lo_a[g.kick[1]] = 1.6;
	const out = [
		mk("clean", lo0, mid0, hi0),
		mk("uneven-vel", lo_u, mid0, hi0),
		mk("accent-off1", lo_a, mid0, hi0),
		/* 2. kick click leaking into mid */
		mk("click-bleed", lo0, mid0.map((x, i) => x + 0.6 * lo0[i]), hi0),
	];
	/* 3. ghost notes and bleed, then a swung snare spilling a step */
	const lo_g = add_noise(lo0, 0.25, 0.18, r);
	const mid_g = add_noise(mid0, 0.35, 0.22, r);

	mid_g[(g.snare[0] + 2) % 16] += 0.4;
	mid_g[(g.snare[0] + 5) % 16] += 0.3;
	out.push(mk("ghost+bleed", lo_g, mid_g, add_noise(hi0, 0.3, 0.22, r)));
	const mid_sw = new Array<number>(16).fill(0);

	for (const h of g.snare)
	{
		mid_sw[h] += 0.65;
		mid_sw[(h + 1) % 16] += 0.35;
	}
	out.push(mk("swung-spill", add_noise(lo0, 0.15, 0.15, r),
		add_noise(mid_sw, 0.2, 0.15, r), add_noise(hi0, 0.2, 0.18, r)));
	return out;
}

/* 5 grooves x 6 degradations x 5 rotations (150), + 15 clave and tresillo
 * with a stray hit, + 60 noise controls */
function build_suite(): t_case[]
{
	const cases: t_case[] = [];
	const r = loops_rng(2026);

	/* 1. the grooves */
	for (const g of GROOVES)
	{
		for (let trial = 0; trial < 5; trial++)
			cases.push(...degraded(g, Math.floor(r() * 16), r));
	}
	/* 2. single-layer shapes with one stray hit */
	const shapes: [string, number[]][] = [
		["tresillo (3+3+2)", [0, 6, 12]],
		["son clave", [0, 3, 6, 10, 12]],
		["bossa nova", [0, 3, 6, 10, 13]],
	];

	for (const [name, hits] of shapes)
	{
		for (let trial = 0; trial < 5; trial++)
		{
			const rot = Math.floor(r() * 16);
			const p = add_noise(hit_vec(hits), 0.2, 0.16, r);
			const stray = [1, 2, 4, 5, 7, 8, 9, 11, 14, 15]
				.find((s) => !hits.includes(s)) ?? 1;

			p[stray] += 0.5;
			const flat = add_noise(FLAT(), 0.1, 0.04, r);

			cases.push({
				tag: "shape+stray", expected: name,
				bands: [flat, rot_arr(p, rot), flat],
			});
		}
	}
	/* 3. noise controls: nothing may be named */
	for (let trial = 0; trial < 30; trial++)
	{
		const band = (): number[] => add_noise(FLAT(), 0, 0.12, r);

		cases.push({
			tag: "neg-flat", expected: "", bands: [band(), band(), band()],
		});
		const rnd = (): number[] => Array.from({ length: 16 }, () => r());

		cases.push({
			tag: "neg-random", expected: "", bands: [rnd(), rnd(), rnd()],
		});
	}
	return cases;
}

/* how many cases of each tag are named right */
function score_suite(): Map<string, { ok: number; n: number }>
{
	const by_tag = new Map<string, { ok: number; n: number }>();

	for (const c of build_suite())
	{
		const st = by_tag.get(c.tag) ?? { ok: 0, n: 0 };

		st.n++;
		if (theory_name_groove(c.bands, 16).groove === c.expected)
			st.ok++;
		by_tag.set(c.tag, st);
	}
	return by_tag;
}

test(
	"B8 When the 5 grooves are given at any rotation, uneven, with the " +
	"kick click in mid, with ghost notes or swung, then theory_name_groove " +
	"names the groove and the rotation of its downbeat",
	() =>
{
	const by_tag = score_suite();
	let ok = 0, n = 0;

	/* 1. every degradation of a groove is named; a shape may lose one in 15 */
	for (const tag of ["clean", "uneven-vel", "accent-off1", "click-bleed",
		"ghost+bleed", "swung-spill", "shape+stray"])
	{
		const st = by_tag.get(tag) ?? { ok: 0, n: 0 };

		ok += st.ok;
		n += st.n;
		assert.ok(st.ok >= st.n - (tag === "shape+stray" ? 2 : 0),
			`${tag}: ${st.ok}/${st.n}`);
	}
	assert.equal(n, 165);
	assert.ok(ok / n >= 0.98, `recall ${ok}/${n}`);
	/* 2. the rotation: a rotated breakbeat comes back with its downbeat */
	const bb = [hit_vec([0, 10]), hit_vec([4, 12]), hit_vec(EIGHTHS_16)]
		.map((a) => rot_arr(a, 5));
	const named = theory_name_groove(bb, 16);

	assert.equal(named.groove, "breakbeat");
	assert.equal(named.rot, 5);
	assert.deepEqual(named.names, ["breakbeat kick", "backbeat", ""]);
});

const EIGHTHS_16 = [0, 2, 4, 6, 8, 10, 12, 14];

test(
	"B9 When a band is flat, random or empty, then no groove is named, and " +
	"a lone clave or tresillo with one stray hit is still named",
	() =>
{
	const by_tag = score_suite();
	const flat = by_tag.get("neg-flat") ?? { ok: 0, n: 0 };
	const rnd = by_tag.get("neg-random") ?? { ok: 0, n: 0 };

	assert.equal(flat.ok, flat.n, `flat ${flat.ok}/${flat.n}`);
	assert.ok((flat.ok + rnd.ok) / (flat.n + rnd.n) >= 0.88,
		`rejected ${flat.ok + rnd.ok}/${flat.n + rnd.n}`);
	const zero = [0, 1, 2].map(() => new Array<number>(16).fill(0));

	assert.equal(theory_name_groove(zero, 16).groove, "");
});

test(
	"B10 When the bands are scaled or offset by any amount, then the answer " +
	"is the same; a 0.5x-tempo rock bar still reads rock, a 12-step bar " +
	"reads waltz (3/4)",
	() =>
{
	/* 1. scale and offset on a rotated breakbeat */
	const bb = [
		rot_arr(hit_vec([0, 10]), 5).map((x) => 200 + x * 1200),
		rot_arr(hit_vec([4, 12]), 5).map((x) => 0.002 + x * 0.01),
		rot_arr(hit_vec(EIGHTHS_16), 5),
	];
	const r_bb = theory_name_groove(bb, 16);

	assert.equal(r_bb.groove, "breakbeat");
	assert.equal(r_bb.rot, 5);
	assert.ok(r_bb.margin > 0.05);
	/* 2. two rock bars in 16 steps: snare on the mid band only */
	const half_rock = [
		hit_vec([0, 4, 8, 12]), hit_vec([2, 6, 10, 14]),
		new Array<number>(16).fill(0),
	];

	assert.equal(theory_name_groove(half_rock, 16).groove, "rock / pop beat");
	/* 3. a 12-step waltz, rotated */
	const waltz = [
		rot_arr(hit_vec([0], 12), 4), rot_arr(hit_vec([4, 8], 12), 4),
		new Array<number>(12).fill(0),
	];
	const r_waltz = theory_name_groove(waltz, 12);

	assert.equal(r_waltz.groove, "waltz (3/4)");
	assert.equal(r_waltz.rot, 4);
});

test(
	"B11 When prev holds a groove and rotation, then a symmetric accent " +
	"does not move the rotation, and a real change of groove still wins",
	() =>
{
	/* 1. lock onto rock at rotation 3 */
	const zero = (): number[] => new Array<number>(16).fill(0);
	const rock = [
		rot_arr(hit_vec([0, 8]), 3), rot_arr(hit_vec([4, 12]), 3), zero(),
	];
	const r1 = theory_name_groove(rock, 16);

	assert.equal(r1.groove, "rock / pop beat");
	assert.equal(r1.rot, 3);
	/* 2. a louder beat 3 must not flip the rotation to it */
	const accent = [
		rot_arr(hit_vec([0, 8], 16, [0.95, 1.05]), 3),
		rot_arr(hit_vec([4, 12]), 3), zero(),
	];
	const r2 = theory_name_groove(accent, 16, r1.state);

	assert.equal(r2.groove, "rock / pop beat");
	assert.equal(r2.rot, 3);
	/* 3. a genuine switch to dembow wins over the hysteresis */
	const dembow = [hit_vec([0, 4, 8, 12]), hit_vec([3, 6, 11, 14]), zero()];

	assert.equal(theory_name_groove(dembow, 16, r2.state).groove,
		"dembow (reggaeton)");
});

test(
	"B14 When stride is 4, then the downbeat is tried on every 4th step " +
	"only: a groove a whole number of beats round reads as with 1, one an " +
	"eighth round gets a rotation on a beat where 1 gives the eighth (the " +
	"old namer ignored the stride and gave the eighth)",
	() =>
{
	/* 1. every groove, every eighth round, named with every step and from
	 * the beats only */
	for (const g of GROOVES)
	{
		const clean = [hit_vec(g.kick), hit_vec(g.snare), hit_vec(g.hat)];

		for (let r = 0; r < 16; r += 2)
		{
			const bands = clean.map((a) => rot_arr(a, r));
			const one = theory_name_groove(bands, 16);
			const four = theory_name_groove(bands, 16, undefined, 4);
			const at = `${g.name} ${r} steps round`;

			assert.equal(one.groove, g.name, at);
			assert.equal(one.rot % 4, r % 4, at);
			/* whole beats: the same answer; an eighth: a beat */
			if (r % 4 === 0)
			{
				assert.equal(four.groove, one.groove, at);
				assert.equal(four.rot, one.rot, at);
			}
			else
				assert.equal(four.rot % 4, 0, `${at}: rotation ${four.rot}`);
		}
	}
});
