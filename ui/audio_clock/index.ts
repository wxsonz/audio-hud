// ui/audio_clock: the worker that runs the engine on the audio clock and
// posts results.
// Moved from worker.ts (all 108 lines). Contract: CONTRACT.md.
export { clock_create } from "./audio_clock.ts";
export type
{
	t_clock, t_clock_deps, t_pcm_body, t_pcm_chunk, t_pcm_reader,
	t_pcm_response,
} from "./audio_clock_types.ts";
