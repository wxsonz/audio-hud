// ui/format: the felt double time of a locked tempo (hot jazz, tango, samba).
// Moved from hud.ts lines 940-945; the tempo is an argument now, not a global.
import { BPM_MAX, BPM_MIN, type t_tempo_view } from "../../shared/index.ts";

/* the eighth-note level, when it is nearly as strong as the beat; else NaN */
export function format_feels_2x(tempo: t_tempo_view | null): number
{
	/* 1. no lock, no double time */
	if (tempo === null || !Number.isFinite(tempo.locked))
		return NaN;
	/* 2. the double must be a tempo the engine tracks */
	const doubled = tempo.locked * 2;

	if (doubled > BPM_MAX)
		return NaN;
	/* 3. its vote must be strong enough */
	if (tempo.votes[doubled - BPM_MIN] >= 0.75)
		return doubled;
	return NaN;
}
