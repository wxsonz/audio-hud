// PROOF-3: what the engine produces today, per scenario, as the page receives it.
// Exact compare with tests/golden/data/dsp_<name>.json.
import { test } from "node:test";
import { golden_check } from "./golden.ts";
import { run_scenario } from "./engine_run.ts";
import type { t_scenario } from "./engine_run.ts";
import
{
	concat, drums, mix, pink, silence, sine, tones,
} from "./signals.ts";
import type { t_drum } from "./signals.ts";

const hats: t_drum[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map(
	(p) => [p, "hat"] as t_drum);
const four_floor: t_drum[] = [
	[0, "kick"], [1, "kick"], [2, "kick"], [3, "kick"],
	[1, "snare"], [3, "snare"], ...hats,
];
const g = [196.0, 246.94, 293.66];
const c = [261.63, 329.63, 392.0];
const d = [293.66, 369.99, 440.0];
const progression = concat(
	...Array.from({ length: 3 }, () => [g, c, d, g].map((x) => tones(x, 2)))
		.flat());

const scenarios: t_scenario[] = [
	{
		name: "silence",
		pcm: silence(3),
		spectral: true,
	},
	{
		/* digital silence for 2 s, then a tone: the silence gate wakes up */
		name: "silence_then_sine",
		pcm: concat(silence(2), sine(1000, -20, 1.5)),
		spectral: true,
	},
	{
		name: "full_scale_sine",
		pcm: sine(997, 0, 2),
		spectral: true,
	},
	{
		/* EBU Tech 3341 reference level; loudness only */
		name: "sine_minus_23_loudness_only",
		pcm: sine(1000, -23, 25),
		spectral: false,
	},
	{
		name: "pink_noise",
		pcm: pink(5, 0.1),
		spectral: true,
	},
	{
		name: "stereo_offset",
		pcm: mix(
			sine(330, -12, 4, { right: 0.35, phase: 0.4 }),
			pink(4, 0.02, 9, true)),
		spectral: true,
	},
	{
		/* every per-hop output in full: 0.5 s is 46 columns */
		name: "short_burst_full_columns",
		pcm: mix(pink(0.5, 0.05, 5), sine(440, -15, 0.5)),
		spectral: true,
		full_cols: true,
	},
	{
		name: "drums_128_bpm",
		pcm: drums(128, 14, four_floor),
		spectral: true,
	},
	{
		name: "drums_and_tones_mix",
		pcm: mix(drums(120, 12, four_floor), tones(c, 12, 0.05)),
		spectral: true,
	},
	{
		name: "chord_progression",
		pcm: progression,
		spectral: true,
	},
	{
		/* the controls the page uses: volume compensation, then new track */
		name: "gain_then_reset",
		pcm: pink(6, 0.1, 21),
		spectral: true,
		controls: [
			{ at_chunk: 20, kind: "gain", db: 6 },
			{ at_chunk: 40, kind: "reset" },
		],
	},
];

for (const sc of scenarios)
{
	test(`pinned dsp output: ${sc.name}`, () =>
	{
		golden_check(`engine_${sc.name}`, run_scenario(sc));
	});
}
