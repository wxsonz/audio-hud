// ui/format: the vocabulary, one table of thresholds per word.
// Moved from hud.ts lines 947-957. The walker is shared: rows, not branches.
type t_word_step = [number, string];

const PLR_STEPS: t_word_step[] = [
	[8, "crushed"],
	[11, "loud master"],
	[15, "dynamic"],
];

const TEMPO_STEPS: t_word_step[] = [
	[90, "slow · downtempo / half-time"],
	[115, "mid · hip-hop, pop"],
	[130, "house / techno"],
	[145, "trance · dubstep 140"],
	[165, "footwork 160"],
	[185, "drum & bass 170–175"],
	[215, "hardcore · J-core"],
];

const BRIGHT_STEPS: t_word_step[] = [
	[700, "dark"],
	[1400, "warm"],
	[2800, "balanced"],
	[4500, "bright"],
];

const TEXTURE_STEPS: t_word_step[] = [
	[0.02, "tonal"],
	[0.08, "mostly tonal"],
	[0.2, "textured"],
];

const WIDTH_STEPS: t_word_step[] = [
	[0.04, "mono"],
	[0.15, "narrow"],
	[0.3, "wide"],
	[0.5, "very wide"],
];

/* the first row whose limit is above v; `last` when none is */
function format_walk(v: number, steps: t_word_step[], last: string): string
{
	for (const [lim, word] of steps)
	{
		if (v < lim)
			return word;
	}
	return last;
}

export function format_word_plr(plr: number): string
{
	return format_walk(plr, PLR_STEPS, "very dynamic");
}

export function format_word_tempo(bpm: number): string
{
	return format_walk(bpm, TEMPO_STEPS, "speedcore");
}

export function format_word_bright(centroid_hz: number): string
{
	return format_walk(centroid_hz, BRIGHT_STEPS, "thin");
}

export function format_word_texture(flatness: number): string
{
	return format_walk(flatness, TEXTURE_STEPS, "noisy");
}

export function format_word_width(side: number): string
{
	return format_walk(side, WIDTH_STEPS, "phasey");
}
